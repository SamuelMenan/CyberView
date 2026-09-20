//! La importación.
//!
//! **No existe aquí ninguna función de mover ni de borrar**, y no es un
//! descuido: `CLAUDE.md` y `PLAN.md` §10 lo exigen. La capacidad no está
//! escrita, así que un bug no puede borrar las fotos de nadie.
//!
//! `layout` decide dónde va cada archivo y `planner` clasifica sin tocar
//! el disco. Copiar es cosa de `copier`, que llega después.

pub mod layout;
pub mod planner;
