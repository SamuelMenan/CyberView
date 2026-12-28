//! Lo que la ventana hace por sí misma: recortarse a su silueta y taparse
//! mientras cambia de modo.

pub mod clipboard;
#[cfg(windows)]
pub mod drag;
pub mod shape;
pub mod veil;
