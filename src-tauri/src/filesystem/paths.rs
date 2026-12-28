//! Comparar rutas como las compara Windows, y no como cadenas.
//!
//! `DSC1.JPG` y `dsc1.jpg` son el mismo archivo en disco y dos `PathBuf`
//! distintos en Rust. Cualquier decisión sobre si algo pisa a algo tiene
//! que pasar por aquí.

use std::fs::Metadata;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

/// La ruta como clave de comparación, sin distinguir la caja.
pub fn key(path: &Path) -> String {
    path.to_string_lossy().replace('/', "\\").to_lowercase()
}

/// La ruta real, siguiendo enlaces y resolviendo `..`.
///
/// Un destino todavía no existe, así que `canonicalize` sobre él falla. Se
/// resuelve el antepasado más cercano que sí exista y se le añade el resto:
/// sin esto, una unión (`junction`) hacia la tarjeta pasaría por una carpeta
/// cualquiera del disco.
pub fn resolve(path: &Path) -> PathBuf {
    let absolute = std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf());

    for ancestor in absolute.ancestors() {
        if let Ok(real) = ancestor.canonicalize() {
            return match absolute.strip_prefix(ancestor) {
                Ok(rest) if !rest.as_os_str().is_empty() => real.join(rest),
                _ => real,
            };
        }
    }

    absolute
}

/// La unidad de una ruta ya resuelta: `\\?\e:`.
pub fn volume(resolved: &Path) -> Option<String> {
    match resolved.components().next()? {
        Component::Prefix(prefix) => Some(key(Path::new(prefix.as_os_str()))),
        _ => None,
    }
}

/// El mtime en milisegundos. `None` si el sistema no lo da o es anterior
/// a 1970.
pub fn modified_ms(metadata: &Metadata) -> Option<u64> {
    metadata
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()
        .map(|d| d.as_millis() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_key_ignores_case_and_separator() {
        assert_eq!(key(Path::new(r"C:\Out\DSC1.JPG")), key(Path::new("c:/out/dsc1.jpg")));
    }

    #[test]
    fn a_path_that_does_not_exist_resolves_through_its_parent() {
        let base = std::env::temp_dir();
        let resolved = resolve(&base.join("no-existe-cv").join("tampoco"));

        assert!(resolved.starts_with(base.canonicalize().unwrap()));
        assert!(resolved.ends_with("no-existe-cv/tampoco"));
    }

    #[test]
    fn dot_dot_cannot_hide_the_real_folder() {
        let base = std::env::temp_dir();
        assert_eq!(resolve(&base.join("x").join("..").join("y")), resolve(&base.join("y")));
    }
}
