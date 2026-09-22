//! La caché de miniaturas en disco.
//!
//! `key` calcula el nombre; `store` lee y escribe. Son los dos únicos
//! módulos de producción que tocan disco para escribir, y lo hacen
//! siempre bajo el directorio de datos del sistema.

pub mod key;
pub mod playable;
pub mod purge;
pub mod store;
