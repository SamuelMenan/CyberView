//! Preparar la copia reproducible de un vídeo que WebView2 no decodifica.
//!
//! Si la copia ya está en la caché se responde con su ruta y no arranca
//! nada: es lo que hace instantáneo abrir el mismo vídeo por segunda vez.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::app::events::Event;
use crate::app::jobs::Job;
use crate::app::local_data_dir;
use crate::cache::key::playable_key;
use crate::cache::playable::{PlayableCache, Reservation};
use crate::error::{CvError, CvResult};
use crate::filesystem::paths;
use crate::log;
use crate::media::{formats, transcode};
use crate::state::AppState;

/// O la copia ya está —y `path` trae su ruta—, o hay un trabajo en marcha
/// del que llegarán eventos.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayableJob {
    pub job_id: String,
    pub path: Option<String>,
}

/// Cada cuánto se emite el avance, como mucho, en fracción.
const PROGRESS_STEP: f64 = 0.02;

pub fn prepare(app: AppHandle, path: PathBuf) -> CvResult<PlayableJob> {
    let metadata = readable_video(&path)?;

    let cache = PlayableCache::new(&local_data_dir(&app)?);
    let modified = paths::modified_ms(&metadata).unwrap_or(0);
    let key = playable_key(&path, modified, metadata.len());

    let state = app.state::<AppState>();
    let job_id = state.next_id("playable");

    if let Some(ready) = cache.find(&key) {
        return Ok(PlayableJob { job_id, path: Some(ready.to_string_lossy().into_owned()) });
    }

    // Se reserva antes de registrar: si falla, no queda un trabajo fantasma.
    let reservation = cache.reserve(&key, &job_id)?;
    let job = state
        .playables
        .begin(&job_id)
        .ok_or(CvError::Unexpected { detail: Some("id de conversión repetido".into()) })?;

    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || match convert(&app, &path, reservation, &job) {
        Ok(copy) => {
            Event::PlayableReady {
                job_id: job.id().to_string(),
                path: copy.to_string_lossy().into_owned(),
            }
            .emit(&app);

            /* DESPUÉS de confirmar: primero se guarda lo que el usuario
             * espera y luego se hace sitio. */
            cache.purge();
        }
        // Quien canceló ya cambió de pantalla. Se calla.
        Err(CvError::Cancelled) => {}
        Err(error) => {
            log::error("video", &error);
            Event::PlayableError {
                job_id: job.id().to_string(),
                code: error.code(),
                detail: diagnostic(&error),
            }
            .emit(&app)
        }
    });

    Ok(PlayableJob { job_id, path: None })
}

fn convert(app: &AppHandle, path: &Path, reservation: Reservation, job: &Job) -> CvResult<PathBuf> {
    let mut last = 0.0f64;
    transcode::to_playable(path, reservation.path(), job.cancel_flag(), &mut |fraction| {
        if fraction - last >= PROGRESS_STEP {
            last = fraction;
            Event::PlayableProgress { job_id: job.id().to_string(), fraction }.emit(app);
        }
    })?;
    reservation.commit()
}

/// Abre el vídeo en el reproductor de Windows. La última salida, cuando ni
/// WebView2 ni la conversión pueden con él.
///
/// Es un comando propio y no el permiso `open_path` del plugin porque aquel
/// abriría a la página cualquier archivo del disco. Este solo abre vídeos.
pub fn open_externally(app: &AppHandle, path: &Path) -> CvResult<()> {
    use tauri_plugin_opener::OpenerExt;

    readable_video(path)?;
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|e| CvError::Unexpected { detail: Some(e.to_string()) })
}

/// La ruta llega desde la página: tiene que ser un vídeo soportado. Sin
/// esto, un fallo en ella pondría a Media Foundation a abrir lo que fuera.
fn readable_video(path: &Path) -> CvResult<std::fs::Metadata> {
    if formats::kind_for_path(path) != formats::MediaKind::Video {
        return Err(CvError::UnsupportedFormat { path: path.to_path_buf() });
    }

    let metadata = std::fs::metadata(path).map_err(|e| CvError::from_io(path, &e))?;
    if !metadata.is_file() {
        return Err(CvError::Unreadable { path: path.to_path_buf(), detail: None });
    }
    Ok(metadata)
}

/// El detalle técnico, **solo en desarrollo**. `CvError` sigue sin
/// serializarlo; esto es un evento aparte, porque todos los caminos de la
/// conversión salen con el mismo código y lo que los distingue está aquí.
fn diagnostic(error: &CvError) -> Option<String> {
    error.detail().filter(|_| cfg!(debug_assertions)).map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempRoot;

    #[test]
    fn only_existing_videos_get_through() {
        let fx = TempRoot::new("playable-gate");
        assert!(readable_video(&fx.file("MOV1.AVI", b"x")).is_ok());

        let code = |path: &Path| readable_video(path).unwrap_err().code();
        assert_eq!(code(&fx.file("programa.exe", b"x")), "unsupported-format");
        assert_eq!(code(&fx.file("DSC1.JPG", b"x")), "unsupported-format");
        assert_eq!(code(&fx.path().join("falta.mp4")), "not-found");
    }
}
