//! Lo que la cuadrícula cuenta de sí misma.

use std::path::PathBuf;

use tauri::{AppHandle, Manager};

use crate::error::CvResult;
use crate::media::thumbnail;
use crate::state::AppState;

/// Las celdas montadas, primero las `visible` que se ven, y a qué tamaño piden. Vacío al
/// cerrar la cuadrícula.
#[tauri::command]
pub async fn look_at(app: AppHandle, paths: Vec<PathBuf>, visible: usize, size: u32) -> CvResult<()> {
    let state = app.state::<AppState>();
    if thumbnail::is_valid_size(size) {
        state.desk().look(paths, visible, size);
        state.ahead.start(&app);
    }
    Ok(())
}
