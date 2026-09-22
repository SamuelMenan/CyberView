//! `scan_folder` y `cancel_scan`.
//!
//! La capa fina de `PLAN.md` §3: valida, delega y traduce lo que el
//! walker empuja a los cinco eventos del contrato. Toda la lógica de
//! recorrido vive en `filesystem::scanner`; aquí no hay ni un `WalkDir`.
//!
//! `scan_folder` **no devuelve los archivos**. Devuelve un `scan_id` y se
//! va, y los archivos llegan por `scan:batch`. Es la decisión de
//! `PLAN.md` §2.2 y la razón de que la galería se llene con los primeros
//! 200 archivos en vez de a los tres minutos.

use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::error::{CvError, CvResult};
use crate::filesystem::scanner::{self, MediaItem, ScanSink, ScanTotals};
use crate::metadata::model;
use crate::state::{AppState, ScanId};

/// `PLAN.md` §2.2: el progreso se estrangula a 4/s. Emitir un evento de
/// IPC por cada lote de 200 archivos en un SSD saturaría el WebView con
/// actualizaciones que nadie puede leer.
const PROGRESS_INTERVAL: Duration = Duration::from_millis(250);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct StartedPayload {
    scan_id: ScanId,
    root: PathBuf,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct BatchPayload {
    scan_id: ScanId,
    items: Vec<MediaItem>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ProgressPayload {
    scan_id: ScanId,
    dirs: u64,
    files: u64,
    bytes: u64,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct FinishedPayload {
    scan_id: ScanId,
    totals: ScanTotals,
}

/// Qué cámara hizo estas fotos, o `None` si no se sabe.
///
/// Evento aparte y posterior a `scan:finished`: ver por qué donde se
/// emite. `None` no es un fallo — `SPEC.md` §27 manda enseñar `SD CARD`
/// cuando no se sabe, y **no inventar** detección de hardware.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct CameraPayload {
    scan_id: ScanId,
    model: Option<String>,
}

/// `{scan_id, path, code}`. Va el código y no la frase porque esto se
/// emite una vez por entrada ilegible: mandar la frase entera miles de
/// veces sería absurdo, y el frontend ya sabe traducir un código.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ErrorPayload {
    scan_id: ScanId,
    path: Option<PathBuf>,
    code: String,
}

/// Convierte lo que empuja el walker en eventos de Tauri.
///
/// Es la única pieza que conoce a la vez el walker y el IPC, y por eso es
/// tan corta: si aquí apareciera lógica de recorrido, estaría en el sitio
/// equivocado.
struct EventSink {
    app: AppHandle,
    scan_id: ScanId,
    last_progress: Instant,
    /// Las primeras imágenes vistas. Ver `metadata::model`.
    sample: Vec<PathBuf>,
}

impl ScanSink for EventSink {
    fn batch(&mut self, items: Vec<MediaItem>) {
        /* Los primeros archivos, para deducir la cámara cuando esto
         * acabe. Se guardan aquí y no se leen aquí: leer EXIF a mitad del
         * recorrido es justo lo que `PLAN.md` §6 prohíbe, porque metería
         * una apertura de archivo dentro del bucle del walker. */
        if self.sample.len() < model::SAMPLE_SIZE {
            for item in &items {
                if self.sample.len() >= model::SAMPLE_SIZE {
                    break;
                }
                if model::worth_sampling(&item.path) {
                    self.sample.push(item.path.clone());
                }
            }
        }

        let _ = self.app.emit(
            "scan:batch",
            BatchPayload { scan_id: self.scan_id.clone(), items },
        );
    }

    /// El estrangulamiento vive aquí y no en el walker porque solo esta
    /// capa sabe qué es caro: llamar a una función no cuesta nada, emitir
    /// por IPC sí.
    fn progress(&mut self, totals: ScanTotals) {
        if self.last_progress.elapsed() < PROGRESS_INTERVAL {
            return;
        }
        self.last_progress = Instant::now();
        self.emit_progress(totals);
    }

    fn error(&mut self, error: CvError) {
        let _ = self.app.emit(
            "scan:error",
            ErrorPayload {
                scan_id: self.scan_id.clone(),
                path: error.path().cloned(),
                code: error.code().to_string(),
            },
        );
    }
}

impl EventSink {
    /// Sin estrangular. Se usa para el último progreso, que tiene que
    /// salir sí o sí: si cayera dentro de la ventana de 250 ms, la barra
    /// se quedaría congelada en el penúltimo valor para siempre.
    fn emit_progress(&self, totals: ScanTotals) {
        let _ = self.app.emit(
            "scan:progress",
            ProgressPayload {
                scan_id: self.scan_id.clone(),
                dirs: totals.dirs,
                files: totals.files,
                bytes: totals.bytes,
            },
        );
    }
}

/// Arranca un escaneo y devuelve su identificador.
///
/// Valida antes de lanzar el hilo para que una carpeta que no existe se
/// conteste en el acto, con su frase, en vez de como un escaneo vacío que
/// el usuario tiene que interpretar.
#[tauri::command]
pub fn scan_folder(
    app: AppHandle,
    state: State<'_, AppState>,
    path: PathBuf,
) -> CvResult<ScanId> {
    let metadata = std::fs::metadata(&path).map_err(|e| CvError::from_io(&path, &e))?;
    if !metadata.is_dir() {
        return Err(CvError::NotADirectory { path });
    }

    let (scan_id, cancel) = state.begin_scan();

    let _ = app.emit(
        "scan:started",
        StartedPayload { scan_id: scan_id.clone(), root: path.clone() },
    );

    spawn_scan(app, scan_id.clone(), path, cancel);
    Ok(scan_id)
}

/// Lo mismo, pero desde lo que se ha soltado sobre la ventana.
///
/// `SPEC.md` §24: una carpeta, un `DCIM`, o un puñado de archivos. Los
/// tres son el mismo gesto —"mira aquí"— y acaban en el mismo recorrido.
///
/// # Qué se valida, y qué no
///
/// Que haya al menos una ruta, y que **alguna** exista. Lo que no se hace
/// es exigir que existan todas: soltar seis archivos de los que uno
/// acaba de moverse no es motivo para no mirar los otros cinco. Ese que
/// falta sale por `scan:error` y suma a los saltados, que es la regla de
/// siempre — un fallo por entrada no aborta nada.
///
/// Tampoco se exige que sean carpetas, al revés que `scan_folder`: aquí
/// un archivo suelto es exactamente lo que se espera.
#[tauri::command]
pub fn open_paths(
    app: AppHandle,
    state: State<'_, AppState>,
    paths: Vec<PathBuf>,
) -> CvResult<ScanId> {
    let Some(first) = paths.first().cloned() else {
        return Err(CvError::Unexpected { detail: Some("empty drop".into()) });
    };

    /* Si NINGUNA existe, se contesta en el acto con su frase, igual que
     * hace `scan_folder`: un escaneo vacío que el usuario tiene que
     * interpretar es peor que un error. */
    if !paths.iter().any(|p| p.exists()) {
        let error = std::fs::metadata(&first)
            .err()
            .map(|e| CvError::from_io(&first, &e))
            .unwrap_or(CvError::NotFound { path: first, detail: None });
        return Err(error);
    }

    let (scan_id, cancel) = state.begin_scan();

    /* La raíz que se anuncia es la primera. La franja de estado enseña
     * una ruta, no seis, y con una sola cosa soltada —el caso normal— es
     * exactamente la correcta. */
    let _ = app.emit(
        "scan:started",
        StartedPayload { scan_id: scan_id.clone(), root: root_label(&paths) },
    );

    spawn_scan_many(app, scan_id.clone(), paths, cancel);
    Ok(scan_id)
}

/// Qué ruta se enseña como origen de lo soltado.
///
/// Con una sola, ella. Con varias, su carpeta común si la tienen, porque
/// es de donde el usuario cree que las ha sacado. Si no la tienen —dos
/// unidades distintas— la primera, que al menos es verdad a medias.
fn root_label(paths: &[PathBuf]) -> PathBuf {
    if paths.len() == 1 {
        return paths[0].clone();
    }

    let mut parents = paths.iter().map(|p| p.parent());
    let first = parents.next().flatten();

    match first {
        Some(parent) if parents.all(|other| other == Some(parent)) => parent.to_path_buf(),
        _ => paths[0].clone(),
    }
}

/// El recorrido bloquea, así que va a un hilo del pool y no al runtime
/// asíncrono: `walkdir` no es `await`-able y retenerlo ahí congelaría
/// todo lo demás.
fn spawn_scan(app: AppHandle, scan_id: ScanId, root: PathBuf, cancel: Arc<AtomicBool>) {
    spawn_scan_many(app, scan_id, vec![root], cancel);
}

fn spawn_scan_many(app: AppHandle, scan_id: ScanId, roots: Vec<PathBuf>, cancel: Arc<AtomicBool>) {
    tauri::async_runtime::spawn_blocking(move || {
        let mut sink = EventSink {
            app: app.clone(),
            scan_id: scan_id.clone(),
            last_progress: Instant::now(),
            sample: Vec::with_capacity(model::SAMPLE_SIZE),
        };

        let totals = scanner::scan_many(&roots, &cancel, &mut sink);

        // El último progreso se fuerza: si cayera dentro de la ventana de
        // estrangulamiento, la barra se quedaría en el penúltimo valor.
        sink.emit_progress(totals);

        let _ = app.emit(
            "scan:finished",
            FinishedPayload { scan_id: scan_id.clone(), totals },
        );

        /* Y la cámara, DESPUÉS del `scan:finished`.
         *
         * Va en un evento aparte y no dentro de aquel a propósito: son
         * veinte lecturas de cabecera, y desde un lector USB 2.0 eso
         * puede ser medio segundo. Meterlas antes retrasaría el
         * SCAN COMPLETE y el orden final de la cuadrícula por un rótulo.
         * Que llegue tarde no molesta a nadie; que la galería llegue
         * tarde, sí. */
        let _ = app.emit(
            "scan:camera",
            CameraPayload {
                scan_id: scan_id.clone(),
                model: model::deduce(&sink.sample),
            },
        );

        // Se quita del registro pase lo que pase, incluso si lo
        // cancelaron: si no, el mapa crecería para siempre.
        tauri::Manager::state::<AppState>(&app).finish_scan(&scan_id);
    });
}

/// Marca un escaneo para que pare.
///
/// No devuelve error si el escaneo ya no existe. El usuario pidió que
/// parase y está parado; contestarle con un fallo sería ruido.
#[tauri::command]
pub fn cancel_scan(state: State<'_, AppState>, scan_id: String) -> bool {
    state.cancel_scan(&scan_id)
}
