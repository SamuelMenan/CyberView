//! Unidades y cámaras. La lógica está en `app::drives`.

use std::path::PathBuf;

use crate::app;
use crate::error::CvResult;
use crate::filesystem::drives::{self, Drive};

/// Las de ahora mismo, para el primer pintado. Después manda
/// `drives:changed`.
#[tauri::command]
pub async fn list_drives() -> CvResult<Vec<Drive>> {
    app::blocking(|| Ok(drives::list())).await
}

#[tauri::command]
pub async fn detect_camera(mount: PathBuf) -> CvResult<Option<String>> {
    app::blocking(move || Ok(app::drives::camera_of(&mount))).await
}
