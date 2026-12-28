//! Escanear una carpeta, una tarjeta o lo que se suelte en la ventana.
//!
//! No devuelve los archivos: devuelve un id, y llegan por `scan:batch`. Es
//! lo que hace que la galería se llene con los primeros 200 en vez de a los
//! tres minutos (`PLAN.md` §2.2).

use std::path::{Path, PathBuf};
use std::time::Instant;

use tauri::{AppHandle, Manager};

use crate::app::events::Event;
use crate::app::jobs::Job;
use crate::app::library;
use crate::app::PROGRESS_INTERVAL;
use crate::error::{CvError, CvResult};
use crate::filesystem::scanner::{self, MediaItem, ScanSink, ScanTotals};
use crate::log;
use crate::metadata::model;
use crate::state::AppState;

/// Escanea una carpeta. Una que no existe se contesta en el acto, con su
/// frase, y no como un escaneo vacío que haya que interpretar.
pub fn folder(app: AppHandle, path: PathBuf) -> CvResult<String> {
    let metadata = std::fs::metadata(&path).map_err(|e| CvError::from_io(&path, &e))?;
    if !metadata.is_dir() {
        return Err(CvError::NotADirectory { path });
    }

    start(app, vec![path])
}

/// Lo mismo, desde lo soltado sobre la ventana (`SPEC.md` §24).
///
/// Basta con que **alguna** ruta exista: que falte un archivo de seis no es
/// motivo para no mirar los otros cinco. El que falta sale por `scan:error`.
pub fn dropped(app: AppHandle, paths: Vec<PathBuf>) -> CvResult<String> {
    let Some(first) = paths.first() else {
        return Err(CvError::Unexpected { detail: Some("empty drop".into()) });
    };

    if !paths.iter().any(|p| p.exists()) {
        return Err(match std::fs::metadata(first) {
            Err(e) => CvError::from_io(first, &e),
            Ok(_) => CvError::NotFound { path: first.clone(), detail: None },
        });
    }

    start(app, paths)
}

fn start(app: AppHandle, roots: Vec<PathBuf>) -> CvResult<String> {
    let state = app.state::<AppState>();
    let scan_id = state.next_id("scan");
    let job = state
        .scans
        .begin(&scan_id)
        .ok_or(CvError::Unexpected { detail: Some("id de escaneo repetido".into()) })?;

    Event::ScanStarted { scan_id: scan_id.clone(), root: root_label(&roots).to_path_buf() }
        .emit(&app);

    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || run(&app, &roots, &job));
    Ok(scan_id)
}

fn run(app: &AppHandle, roots: &[PathBuf], job: &Job) {
    let mut reporter = Reporter {
        app,
        scan_id: job.id().to_string(),
        last_progress: Instant::now(),
        sample: Vec::with_capacity(model::SAMPLE_SIZE),
        found: Vec::new(),
    };

    let totals = scanner::scan_many(roots, job.cancel_flag(), &mut reporter);

    // El último se fuerza: dentro de la ventana de estrangulamiento, la
    // barra se quedaría congelada en el penúltimo valor.
    reporter.emit_progress(totals);

    app.state::<AppState>().ahead.set(reporter.found.iter().map(|item| &item.path));
    let scan_id = reporter.scan_id.clone();
    Event::ScanFinished { scan_id: scan_id.clone(), totals }.emit(app);

    /* La cámara va DESPUÉS y aparte: son veinte lecturas de cabecera, y
     * desde un lector USB 2.0 puede ser medio segundo. Un rótulo puede
     * llegar tarde; la galería no. */
    Event::ScanCamera { scan_id, model: model::deduce(&reporter.sample) }.emit(app);
    /* Y lo último, leer los datos de todos: son miles de archivos. */
    library::describe(app, &reporter.found, job);
}

/// Qué ruta se enseña como origen: la única, o la carpeta común, que es de
/// donde el usuario cree haberlas sacado. Si no la hay, la primera.
fn root_label(paths: &[PathBuf]) -> &Path {
    let first = &paths[0];
    match first.parent() {
        Some(parent) if paths.len() > 1 && paths.iter().all(|p| p.parent() == Some(parent)) => {
            parent
        }
        _ => first,
    }
}

struct Reporter<'a> {
    app: &'a AppHandle,
    scan_id: String,
    last_progress: Instant,
    /// Las primeras imágenes, para deducir la cámara **al acabar**. Leer
    /// EXIF aquí metería una apertura de archivo en el bucle del recorrido,
    /// que es lo que `PLAN.md` §6 prohíbe.
    sample: Vec<PathBuf>,
    found: Vec<MediaItem>,
}

impl ScanSink for Reporter<'_> {
    fn batch(&mut self, mut items: Vec<MediaItem>) {
        if let Ok(marks) = self.app.state::<AppState>().marks(self.app) {
            library::mark(marks, &mut items);
        }
        self.found.extend_from_slice(&items);
        let missing = model::SAMPLE_SIZE.saturating_sub(self.sample.len());
        self.sample.extend(
            items
                .iter()
                .map(|item| &item.path)
                .filter(|path| model::worth_sampling(path))
                .take(missing)
                .cloned(),
        );

        Event::ScanBatch { scan_id: self.scan_id.clone(), items }.emit(self.app);
    }

    fn progress(&mut self, totals: ScanTotals) {
        if self.last_progress.elapsed() < PROGRESS_INTERVAL {
            return;
        }
        self.last_progress = Instant::now();
        self.emit_progress(totals);
    }

    fn error(&mut self, error: CvError) {
        log::error("scan", &error);
        Event::ScanError {
            scan_id: self.scan_id.clone(),
            path: error.path().cloned(),
            code: error.code(),
        }
        .emit(self.app);
    }
}

impl Reporter<'_> {
    fn emit_progress(&self, totals: ScanTotals) {
        Event::ScanProgress {
            scan_id: self.scan_id.clone(),
            dirs: totals.dirs,
            files: totals.files,
            bytes: totals.bytes,
        }
        .emit(self.app);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_label_is_the_common_folder_or_the_first() {
        let p = |s: &str| PathBuf::from(s);
        assert_eq!(root_label(&[p(r"E:\DCIM")]), Path::new(r"E:\DCIM"));
        assert_eq!(root_label(&[p(r"E:\a\1.jpg"), p(r"E:\a\2.jpg")]), Path::new(r"E:\a"));
        assert_eq!(root_label(&[p(r"E:\a\1.jpg"), p(r"F:\b\2.jpg")]), Path::new(r"E:\a\1.jpg"));
    }
}
