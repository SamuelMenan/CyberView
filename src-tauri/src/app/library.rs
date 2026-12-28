//! Estrellas, historial y datos de los archivos, en marcha.

use std::path::PathBuf;

use tauri::{AppHandle, Manager};

use crate::app::events::Event;
use crate::app::jobs::Job;
use crate::app::local_data_dir;
use crate::error::{CvError, CvResult};
use crate::filesystem::scanner::MediaItem;
use crate::library::details::Index;
use crate::library::identity;
use crate::library::marks::Marks;
use crate::log;
use crate::state::AppState;

pub fn folder(app: &AppHandle) -> CvResult<PathBuf> {
    Ok(local_data_dir(app)?.join("library"))
}

/// Con lo que ya se sabe de cada uno.
pub fn mark(marks: &Marks, items: &mut [MediaItem]) {
    for item in items {
        let key = identity::key(&item.file_name, item.size, item.modified);
        item.rating = marks.rating(&key);
        item.turns = marks.turns(&key);
        item.imported = marks.was_imported(&key);
    }
}

pub fn rate(app: &AppHandle, paths: &[PathBuf], rating: u8) -> CvResult<()> {
    app.state::<AppState>().marks(app)?.rate(&keys_of(paths)?, rating)
}

/// El giro es solo cómo se enseña: el archivo no cambia.
pub fn turn(app: &AppHandle, paths: &[PathBuf], by: u8) -> CvResult<()> {
    app.state::<AppState>().marks(app)?.turn(&keys_of(paths)?, by)
}

/// Los que falten se saltan; si no queda ninguno, la tarjeta ya no está.
fn keys_of(paths: &[PathBuf]) -> CvResult<Vec<String>> {
    let keys: Vec<String> = paths.iter().filter_map(|path| identity::of(path)).collect();
    match paths.first() {
        Some(path) if keys.is_empty() => Err(CvError::NotFound { path: path.clone(), detail: None }),
        _ => Ok(keys),
    }
}

/// Lee los datos de todo lo escaneado y los va mandando. El último aviso lleva
/// `done`, también si no había nada que leer.
pub fn describe(app: &AppHandle, items: &[MediaItem], job: &Job) {
    let scan_id = job.id().to_string();
    if let Ok(folder) = folder(app) {
        let state = app.state::<AppState>();
        /* Uno cada vez: dos escaneos seguidos escribirían el mismo índice. */
        let _turn = state.describing.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let mut index = Index::open(&folder);
        index.read_all(items, job.cancel_flag(), &mut |items| {
            Event::ScanDetails { scan_id: scan_id.clone(), items, done: false }.emit(app);
        });
        if let Err(error) = index.save() {
            log::error("details", &error);
        }
    }
    Event::ScanDetails { scan_id, items: Vec::new(), done: true }.emit(app);
}
