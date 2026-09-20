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
