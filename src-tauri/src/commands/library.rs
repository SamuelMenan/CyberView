//! Las estrellas y el giro.

use std::path::PathBuf;

use tauri::AppHandle;

use crate::app;
use crate::error::CvResult;

#[tauri::command]
pub async fn rate_files(app: AppHandle, paths: Vec<PathBuf>, rating: u8) -> CvResult<()> {
    app::blocking(move || app::library::rate(&app, &paths, rating)).await
}

#[tauri::command]
pub async fn turn_files(app: AppHandle, paths: Vec<PathBuf>, by: u8) -> CvResult<()> {
    app::blocking(move || app::library::turn(&app, &paths, by)).await
}
