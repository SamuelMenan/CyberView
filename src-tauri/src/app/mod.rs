//! Los casos de uso: qué hace el programa cuando se le pide algo.
//!
//! ```text
//! commands  →  app  →  import, filesystem, media, metadata, cache
//! (traduce)   (decide)              (hacen)
//! ```
//!
//! `commands` solo recibe argumentos de la página y devuelve respuestas.
//! Los módulos de abajo no conocen Tauri. Lo que hay en medio —validar,
//! arrancar un trabajo, contar cómo va, poder cancelarlo— vive aquí.

pub mod ahead;
pub mod awake;
pub mod cache;
pub mod closing;
pub mod drives;
pub mod events;
pub mod files;
pub mod import;
pub mod jobs;
pub mod library;
pub mod playable;
pub mod scan;

use std::path::PathBuf;
use std::time::Duration;

use tauri::{AppHandle, Manager};

use crate::error::{CvError, CvResult};
use crate::log;

/// Cada cuánto se cuenta el avance. Más seguido no se ve, y cada aviso
/// repinta algo.
pub const PROGRESS_INTERVAL: Duration = Duration::from_millis(250);

/// Ejecuta trabajo de disco fuera del hilo de la ventana.
///
/// Un comando síncrono de Tauri corre en el hilo principal: mientras lee la
/// tarjeta, la ventana no se mueve ni se repinta. Todo comando que toque
/// disco pasa por aquí.
pub async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> CvResult<T> + Send + 'static,
) -> CvResult<T> {
    let result = tauri::async_runtime::spawn_blocking(work)
        .await
        .unwrap_or_else(|e| Err(CvError::Unexpected { detail: Some(e.to_string()) }));
    if let Err(error) = &result {
        log::error("command", error);
    }
    result
}

/// La raíz de datos de la aplicación. Bajo ella cuelga toda la caché.
pub fn local_data_dir(app: &AppHandle) -> CvResult<PathBuf> {
    app.path().app_local_data_dir().map_err(|_| CvError::Unexpected {
        detail: Some("no hay carpeta de datos local en este sistema".into()),
    })
}
