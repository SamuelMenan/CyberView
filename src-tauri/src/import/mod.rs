//! La importación.
//!
//! **No existe aquí ninguna función que toque el origen**, y no es un
//! descuido: `AGENTS.md` y `PLAN.md` §10 lo exigen. Al origen solo se le
//! hace `File::open`; mover, borrar o renombrar una tarjeta no está
//! escrito en ninguna parte, así que un bug no puede hacerlo.
//!
//! En el DESTINO sí se escribe, porque copiar es el trabajo. Dos
//! operaciones ahí rozan el invariante y merecen quedar dichas:
//! el `rename` de `.cvpart` al nombre final, que `PLAN.md` §10 exige para
//! que no quede nunca un JPEG truncado con nombre bueno, y el borrado de
//! ese `.cvpart` si la copia falla. Las dos van de un lado del destino al
//! otro, sobre archivos que el programa acaba de crear.
//!
//! `layout` decide dónde va cada archivo y `planner` clasifica sin tocar
//! el disco. Copiar es cosa de `copier`, que llega después.

pub mod copier;
pub mod duplicates;
pub mod guard;
pub mod layout;
pub mod planner;
pub mod runner;
