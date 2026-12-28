//! Acciones sobre archivos concretos.

use std::path::PathBuf;

use tauri::AppHandle;

use crate::app::{self, files};
use crate::error::CvResult;
use crate::media::histogram::Histogram;

#[tauri::command]
pub async fn copy_files(paths: Vec<PathBuf>) -> CvResult<()> {
    app::blocking(move || files::copy(&paths)).await
}

#[tauri::command]
pub async fn drag_files(window: tauri::WebviewWindow, paths: Vec<PathBuf>) -> CvResult<()> {
    app::blocking(move || files::drag_out(&window, paths)).await
}

#[tauri::command]
pub async fn show_in_folder(app: AppHandle, path: PathBuf) -> CvResult<()> {
    app::blocking(move || files::show_in_folder(&app, &path)).await
}

#[tauri::command]
pub async fn open_externally(app: AppHandle, path: PathBuf) -> CvResult<()> {
    app::blocking(move || files::open_externally(&app, &path)).await
}

#[tauri::command]
pub async fn show_properties(app: AppHandle, path: PathBuf) -> CvResult<()> {
    app::blocking(move || files::show_properties(&app, &path)).await
}

#[tauri::command]
pub async fn save_snapshot(app: AppHandle, path: PathBuf, at: f64) -> CvResult<PathBuf> {
    app::blocking(move || files::snapshot(&app, &path, at)).await
}

#[tauri::command]
pub async fn read_histogram(path: PathBuf) -> CvResult<Histogram> {
    app::blocking(move || files::read_histogram(&path)).await
}

#[tauri::command]
pub fn launch_paths() -> Vec<PathBuf> {
    files::launch_paths()
}
