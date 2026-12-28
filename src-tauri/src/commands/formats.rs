//! El comando que le da al frontend la lista de extensiones.
//!
//! Es deliberadamente de una línea. Toda la verdad está en
//! `media::formats`; esto solo la cruza al otro lado. En cuanto el
//! frontend llama a esto una vez al arrancar, deja de tener excusa para
//! escribir su propia lista — que es exactamente el bug que AGENTS.md
//! prohíbe.
//!
//! No devuelve `CvResult` porque no puede fallar: no toca el disco, lee
//! constantes compiladas. Un `Result` aquí sería ruido en el frontend,
//! que tendría que manejar un error que nunca llega.

use crate::media::formats::{self, SupportedFormats};

#[tauri::command]
pub fn get_supported_formats() -> SupportedFormats {
    formats::supported_formats()
}
