//! Preparar la copia reproducible de un vídeo.
//!
//! El visor pide esto cuando descubre que WebView2 no sabe decodificar la
//! imagen de un archivo: `videoWidth` a cero con el vídeo ya cargado y
//! sonando. Lo que se prepara es una copia H.264 en la caché
//! (`media/transcode.rs`), y el visor la reproduce por `cvmedia://` como
//! reproduciría cualquier otra cosa.
//!
//! # La forma es la de `import.rs`
//!
//! Trabajo largo: un comando que arranca y devuelve un identificador,
//! eventos para el avance, y una bandera de cancelación en `AppState`. No
//! se inventa nada — es el mismo patrón que el escaneo y la copia, y por
//! los mismos motivos.
//!
//! Con una diferencia que importa: **si la copia ya está hecha, esto no
//! arranca nada**. Responde con la ruta y ahí se acaba, que es lo que hace
//! que abrir el mismo vídeo por segunda vez sea instantáneo.

use std::path::PathBuf;
use std::sync::atomic::Ordering;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::cache::key::playable_key;
use crate::cache::playable::PlayableCache;
use crate::error::{CvError, CvResult};
use crate::media::{formats, transcode};
use crate::state::AppState;

/// Lo que devuelve `prepare_playable`.
///
/// O la copia ya está —y entonces `path` trae su ruta y no hay trabajo—,
/// o hay un trabajo en marcha del que llegarán eventos.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayableJob {
    pub job_id: String,
    /// La ruta de la copia, si ya existía.
    pub path: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProgressPayload {
    job_id: String,
    /// 0–1.
    fraction: f64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ReadyPayload {
    job_id: String,
    path: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ErrorPayload {
    job_id: String,
    code: String,
    /// El paso y el HRESULT. **Solo en compilación de desarrollo.**
    detail: Option<String>,
}

/// El detalle técnico del error, y por qué esto no contradice a
/// `error.rs`.
///
/// `CvError` se serializa a mano como `{code, message}` precisamente para
/// que el `detail` y las rutas **no crucen el IPC**. Esa garantía se
/// mantiene: aquí no se serializa un `CvError`, se construye un evento
/// aparte, y el campo va vacío en cualquier compilación que no sea de
/// desarrollo.
///
/// Hace falta porque sin él el fallo no se puede diagnosticar: todos los
/// caminos de la conversión salen con el mismo `code` —`unreadable`— y lo
/// que distingue "el sistema no tiene este códec" de "esta máquina no sabe
/// codificar H.264" está justo en el detalle. Y esto no tiene consola a la
/// vista donde mirarlo.
///
/// Lo lee **solo** la sonda `Ctrl+Shift+M`. El visor sigue enseñando su
/// frase de siempre: un HRESULT en pantalla es exactamente lo que
/// `CLAUDE.md` prohíbe.
fn diagnostic(error: &CvError) -> Option<String> {
    #[cfg(debug_assertions)]
    {
        error.detail().map(str::to_owned)
    }
    #[cfg(not(debug_assertions))]
    {
        let _ = error;
        None
    }
}

/// Cada cuánto se emite el avance, como mucho, en fracción.
///
/// El conversor ya estrangula por fotogramas; esto evita además que un
/// vídeo corto mande cien eventos para mover una barra que no los
/// distingue.
const PROGRESS_STEP: f64 = 0.02;

/// Deja lista una copia reproducible del vídeo.
///
/// La ruta llega desde la página, así que se filtra igual que en los
/// protocolos: tiene que ser un **vídeo** de un formato soportado. Sin
/// eso, un fallo en la página bastaría para poner a Media Foundation a
/// abrir cualquier archivo del disco.
#[tauri::command]
pub fn prepare_playable(
    app: AppHandle,
    state: State<'_, AppState>,
    path: PathBuf,
) -> CvResult<PlayableJob> {
    if formats::kind_for_path(&path) != formats::MediaKind::Video {
        return Err(CvError::UnsupportedFormat { path });
    }

    let metadata = std::fs::metadata(&path).map_err(|e| CvError::from_io(&path, &e))?;
    if !metadata.is_file() {
        return Err(CvError::Unreadable { path, detail: None });
    }

    let cache = PlayableCache::new(&app_cache_root(&app)?);
    let key = playable_key(&path, mtime_ms(&metadata), metadata.len());

    let job_id = state.next_id("playable");

    /* Nivel 1: ya está hecha. Ni evento, ni hilo, ni nada. */
    if let Some(ready) = cache.find(&key) {
        return Ok(PlayableJob { job_id, path: Some(ready.to_string_lossy().into_owned()) });
    }

    let cancel = state.begin_playable(&job_id);
    let dest = cache.reserve(&key)?;

    let id = job_id.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut last = 0.0f64;
        let result = transcode::to_playable(&path, &dest, &cancel, &mut |fraction| {
            if fraction - last < PROGRESS_STEP {
                return;
            }
            last = fraction;
            let _ = app.emit(
                "playable:progress",
                ProgressPayload { job_id: id.clone(), fraction },
            );
        });

        let cancelled = cancel.load(Ordering::Relaxed);

        match result {
            Ok(()) => match cache.commit(&key) {
                Ok(final_path) => {
                    /* La purga va DESPUÉS de confirmar, no antes: primero
                     * se guarda lo que el usuario está esperando y luego
                     * se hace sitio. Al revés, una caché llena podría
                     * borrar la copia recién hecha. */
                    cache.purge();
                    let _ = app.emit(
                        "playable:ready",
                        ReadyPayload {
                            job_id: id.clone(),
                            path: final_path.to_string_lossy().into_owned(),
                        },
                    );
                }
                Err(error) => {
                    cache.discard(&key);
                    emit_error(&app, &id, &error);
                }
            },
            Err(error) => {
                cache.discard(&key);
                /* Cancelar no es un fallo que anunciar: quien lo pidió ya
                 * cambió de pantalla. Se limpia y se calla. */
                if !cancelled {
                    emit_error(&app, &id, &error);
                }
            }
        }

        state_finish(&app, &id);
    });

    Ok(PlayableJob { job_id, path: None })
}

/// Para una conversión en curso.
///
/// Lo llama el visor al cerrarse o al pasar a otro archivo: dejar una
/// conversión corriendo para un vídeo que ya nadie mira es gastar el
/// ventilador por nada.
#[tauri::command]
pub fn cancel_playable(state: State<'_, AppState>, job_id: String) -> bool {
    state.cancel_playable(&job_id)
}

fn emit_error(app: &AppHandle, job_id: &str, error: &CvError) {
    let _ = app.emit(
        "playable:error",
        ErrorPayload {
            job_id: job_id.to_string(),
            code: error.code().to_string(),
            detail: diagnostic(error),
        },
    );
}

fn state_finish(app: &AppHandle, job_id: &str) {
    if let Some(state) = app.try_state::<AppState>() {
        state.finish_playable(job_id);
    }
}

/// La raíz de datos local, que es de donde cuelga toda la caché.
fn app_cache_root(app: &AppHandle) -> CvResult<PathBuf> {
    app.path().app_local_data_dir().map_err(|e| CvError::Unexpected {
        detail: Some(e.to_string()),
    })
}

fn mtime_ms(metadata: &std::fs::Metadata) -> u64 {
    metadata
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}
