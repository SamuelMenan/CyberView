//! Lo que sabe de fotos y vídeos: abrirlos, encogerlos, convertirlos y
//! servirlos.
//!
//! `formats` es lógica pura y la única lista de extensiones del programa.

pub mod cascade;
#[cfg(windows)]
mod com;
pub mod formats;
pub mod pool;
pub mod protocol;
pub mod shell_thumb;
pub mod thumbnail;
pub mod transcode;
