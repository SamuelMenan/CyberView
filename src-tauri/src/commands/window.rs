//! `set_window_shape`.
//!
//! Capa fina: recibe el contorno que calculó `ShellFrame` y se lo pasa a
//! `window::shape`. La geometría vive en el frontend porque es donde se
//! dibuja; reimplementar las curvas en Rust daría dos siluetas que se
//! separarían en cuanto alguien tocara una.

use crate::error::CvResult;
use crate::window::shape::{self, ShapePoint};

#[tauri::command]
pub fn set_window_shape(window: tauri::WebviewWindow, points: Vec<ShapePoint>) -> CvResult<()> {
    shape::apply(&window, &points)
}

/// Devuelve la ventana a su rectángulo. Se llama al pasar a tamaño
/// completo, donde la silueta ya no pinta nada.
#[tauri::command]
pub fn clear_window_shape(window: tauri::WebviewWindow) -> CvResult<()> {
    shape::clear(&window)
}
