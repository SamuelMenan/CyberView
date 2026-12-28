//! Una copia del vídeo que WebView2 sí sepa reproducir.
//!
//! # Por qué existe
//!
//! Porque los `.MP4` de estas cámaras se abren, suenan y **no se ven**. La
//! sonda del visor (`Ctrl+Shift+M`) lo dejó sin ambigüedad: archivo
//! entero cargado, `HAVE_ENOUGH_DATA`, ningún error, `videoWidth: 0`.
//! WebView2 entiende el contenedor y el audio y no sabe decodificar la
//! pista de imagen — es el riesgo nº 1 de `PLAN.md`, que ya lo preveía
//! para las cámaras de los 2000.
//!
//! Lo que hizo posible ir más allá de la mitigación que ese riesgo
//! decidió es un dato que entonces no se tenía: **Windows sí decodifica
//! estos archivos**. La prueba estaba delante — la miniatura del Shell
//! existe (`media/shell_thumb.rs`), y la pinta un descodificador del
//! sistema que WebView2 no lleva. Si Windows puede decodificarlo, Windows
//! puede convertirlo.
//!
//! Así que aquí no se decodifica nada a mano: se le pide a Media
//! Foundation que lea con sus descodificadores y escriba con su
//! codificador H.264. El resultado va a la caché y el visor lo reproduce
//! por el `cvmedia://` de siempre, con su barra de búsqueda y su volumen,
//! porque es un `<video>` corriente con un MP4 corriente.
//!
//! # Por qué lector/escritor y no una sesión de medios
//!
//! `IMFMediaSession` es la API "de reproductor": asíncrona, con topología
//! y bomba de mensajes. `IMFSourceReader` + `IMFSinkWriter` es un bucle
//! `while` que lee muestras y las escribe, y eso encaja en el
//! `spawn_blocking` donde ya vive todo el trabajo pesado del programa.
//!
//! # Cómo está repartido
//!
//! `session` dirige; `reader` y `writer` abren los dos extremos; `video` y
//! `audio` negocian cada pista; `pump` mueve las muestras y `types` tiene
//! las herramientas que esta API no trae.
//!
//! # Lo que NO hace
//!
//! No toca el original. Lee de él y escribe **solo** en la ruta que le da
//! la caché, que sale de `%LOCALAPPDATA%` y de un hash. La invariante de
//! la tarjeta no se roza.
//!
//! Y no trae ffmpeg, que `PLAN.md` §8 descartó por +80 MB de instalador.
//! Esto no añade ni un byte: el crate `windows` ya estaba para recortar la
//! ventana, y aquí solo se habilita otro módulo suyo.

#[cfg(windows)]
mod audio;
#[cfg(windows)]
mod frame;
#[cfg(windows)]
mod pump;
#[cfg(windows)]
mod reader;
#[cfg(windows)]
mod session;
#[cfg(all(test, windows))]
mod tests;
#[cfg(windows)]
mod types;
#[cfg(windows)]
mod video;
#[cfg(windows)]
mod writer;

use std::path::Path;
use std::sync::atomic::AtomicBool;

#[cfg(not(windows))]
use crate::error::CvError;
use crate::error::CvResult;

#[cfg(windows)]
pub fn to_playable(
    source: &Path,
    dest: &Path,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(f64),
) -> CvResult<()> {
    session::to_playable(source, dest, cancel, on_progress)
}

/// Fuera de Windows no hay Media Foundation. El programa es de Windows
/// (`AGENTS.md`), pero el código compila en otros sitios y quien llama
/// tiene que poder caerse al camino de siempre.
#[cfg(not(windows))]
pub fn to_playable(
    source: &Path,
    _dest: &Path,
    _cancel: &AtomicBool,
    _on_progress: &mut dyn FnMut(f64),
) -> CvResult<()> {
    Err(CvError::UnsupportedFormat { path: source.to_path_buf() })
}

/// El fotograma que se ve en el segundo `at`, a su tamaño real.
#[cfg(windows)]
pub fn frame_at(source: &Path, at: f64) -> CvResult<image::RgbImage> {
    frame::grab(source, at)
}

#[cfg(not(windows))]
pub fn frame_at(source: &Path, _at: f64) -> CvResult<image::RgbImage> {
    Err(CvError::UnsupportedFormat { path: source.to_path_buf() })
}
