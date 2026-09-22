//! Lo que sabe del disco y de los archivos de medios.
//!
//! `formats` es lógica pura y no depende de Tauri: se prueba sola.

pub mod formats;
pub mod original;
pub mod pool;
pub mod protocol;
pub mod shell_thumb;
pub mod thumbnail;
pub mod transcode;
