//! `read_metadata`.
//!
//! Una foto sin EXIF no es un error. Una ruta que no se puede abrir, sí.

use std::path::PathBuf;

use crate::app;
use crate::error::{CvError, CvResult};
use crate::metadata::exif::{self, ExifData};

#[tauri::command]
pub async fn read_metadata(path: PathBuf) -> CvResult<ExifData> {
    app::blocking(move || {
        let metadata = std::fs::metadata(&path).map_err(|e| CvError::from_io(&path, &e))?;
        if !metadata.is_file() {
            return Err(CvError::Unreadable { path, detail: None });
        }
        Ok(exif::read(&path))
    })
    .await
}
