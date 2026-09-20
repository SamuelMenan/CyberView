//! `read_metadata`.
//!
//! Capa fina: valida que el archivo exista y delega en
//! `metadata::exif`. No devuelve error por falta de EXIF —eso no es un
//! fallo, es una foto sin EXIF— pero sí por una ruta que no se puede
//! abrir, que es otra cosa y el usuario merece saberlo.

use std::path::PathBuf;

use crate::error::{CvError, CvResult};
use crate::metadata::exif::{self, ExifData};

#[tauri::command]
pub fn read_metadata(path: PathBuf) -> CvResult<ExifData> {
    let metadata = std::fs::metadata(&path).map_err(|e| CvError::from_io(&path, &e))?;
    if !metadata.is_file() {
        return Err(CvError::Unreadable { path, detail: None });
    }

    Ok(exif::read(&path))
}
