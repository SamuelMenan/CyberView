//! Escanear. La lógica está en `app::scan`.

use std::path::PathBuf;

use tauri::{AppHandle, State};

use crate::app;
use crate::error::CvResult;
use crate::state::AppState;

#[tauri::command]
pub async fn scan_folder(app: AppHandle, path: PathBuf) -> CvResult<String> {
    app::blocking(move || app::scan::folder(app, path)).await
}

#[tauri::command]
pub async fn open_paths(app: AppHandle, paths: Vec<PathBuf>) -> CvResult<String> {
    app::blocking(move || app::scan::dropped(app, paths)).await
}

#[tauri::command]
pub fn cancel_scan(state: State<'_, AppState>, scan_id: String) -> bool {
    state.scans.cancel(&scan_id)
}
