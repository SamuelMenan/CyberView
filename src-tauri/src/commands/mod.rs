//! La puerta de la página: recibe argumentos, llama a `app` y devuelve.
//!
//! Aquí no se decide nada. Si un comando crece más allá de una llamada, lo
//! que crece pertenece a `app` o a su módulo.

pub mod cache;
pub mod drives;
pub mod files;
pub mod formats;
pub mod import;
pub mod library;
pub mod log;
pub mod metadata;
pub mod playable;
pub mod scan;
pub mod thumbs;
pub mod window;
