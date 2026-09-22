//! Capa fina sobre el resto (PLAN.md §3): valida, delega y mapea
//! errores a `CvError`. Aquí no vive lógica de negocio — si un comando
//! crece más allá de eso, lo que crece pertenece a su módulo.

pub mod cache;
pub mod drives;
pub mod formats;
pub mod import;
pub mod metadata;
pub mod playable;
pub mod scan;
pub mod window;
