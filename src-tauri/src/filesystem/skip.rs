//! Qué se salta el walker y por qué.
//!
//! Las exclusiones de `PLAN.md` §6, que no son una lista genérica de
//! "archivos de sistema": están pensadas para tarjetas que han pasado por
//! máquinas reales. Cada entrada aquí evita un síntoma concreto.
//!
//! Lógica pura: decide mirando el nombre, sin tocar el disco. Eso la hace
//! probable sin montar nada y la mantiene barata, que importa cuando se
//! llama 5.000 veces.

use std::path::Path;

/// Carpetas que no se recorren. Se comparan sin distinguir mayúsculas
/// porque FAT32 y exFAT no las distinguen, y la misma tarjeta puede
/// llegar con `MISC` o `Misc` según qué cámara la formateó.
///
/// `MISC` es donde las cámaras guardan sus archivos de gestión (DPOF,
/// órdenes de impresión). Nunca hay medios ahí.
const SKIPPED_DIRS: &[&str] = &[
    "$RECYCLE.BIN",
    "System Volume Information",
    ".Trashes",
    ".Spotlight-V100",
    ".fseventsd",
    "MISC",
];

/// Archivos que se ignoran por nombre completo.
const SKIPPED_FILES: &[&str] = &["Thumbs.db", "desktop.ini"];

/// El prefijo de AppleDouble.
///
/// Cualquier tarjeta que haya pasado por un Mac va llena de estos: son
/// JPEG falsos de 4 KB con el mismo nombre que la foto real. Sin esta
/// regla, la mitad de la cuadrícula serían miniaturas rotas duplicando
/// cada archivo de verdad.
const APPLE_DOUBLE_PREFIX: &str = "._";

/// `PRIVATE/` **no** se excluye, y es deliberado: ahí viven los vídeos
/// AVCHD. Es la trampa evidente de esta lista — parece una carpeta de
/// sistema y es justo donde están los medios que más pesan.
pub fn is_skipped_dir(name: &str) -> bool {
    SKIPPED_DIRS.iter().any(|d| d.eq_ignore_ascii_case(name))
}

pub fn is_skipped_file(name: &str) -> bool {
    if name.starts_with(APPLE_DOUBLE_PREFIX) {
        return true;
    }
    SKIPPED_FILES.iter().any(|f| f.eq_ignore_ascii_case(name))
}

/// La pregunta que hace el walker en cada entrada. `is_dir` viene del
/// propio walker, que ya lo sabe y así se ahorra un `stat`.
pub fn is_skipped(path: &Path, is_dir: bool) -> bool {
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        // Un nombre que no es UTF-8 válido no se salta: se deja pasar y
        // que decida `formats`. Saltarlo escondería archivos por tener un
        // nombre raro, que es peor que listarlos.
        return false;
    };

    if is_dir {
        is_skipped_dir(name)
    } else {
        is_skipped_file(name)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn skips_the_system_folders_from_the_plan() {
        for name in [
            "$RECYCLE.BIN",
            "System Volume Information",
            ".Trashes",
            ".Spotlight-V100",
            ".fseventsd",
            "MISC",
        ] {
            assert!(is_skipped_dir(name), "{name}");
        }
    }

    /// FAT32 no distingue caja y la misma tarjeta llega escrita de formas
    /// distintas según la cámara que la formateó.
    #[test]
    fn folder_matching_ignores_case() {
        assert!(is_skipped_dir("misc"));
        assert!(is_skipped_dir("Misc"));
        assert!(is_skipped_dir("system volume information"));
        assert!(is_skipped_file("THUMBS.DB"));
        assert!(is_skipped_file("Desktop.ini"));
    }

    /// La trampa de la lista: parece de sistema y es donde vive el AVCHD.
    #[test]
    fn private_is_never_skipped() {
        assert!(!is_skipped_dir("PRIVATE"));
        assert!(!is_skipped_dir("AVCHD"));
        assert!(!is_skipped_dir("BDMV"));
        assert!(!is_skipped_dir("DCIM"));
        assert!(!is_skipped_dir("MP_ROOT"));
        assert!(!is_skipped_dir("MSSONY"));
    }

    /// Sin esto, media cuadrícula serían JPEG falsos de 4 KB.
    #[test]
    fn apple_double_files_are_skipped() {
        assert!(is_skipped_file("._DSC01234.JPG"));
        assert!(is_skipped_file("._"));
        assert!(!is_skipped_file("_DSC01234.JPG"), "un solo guion bajo es un nombre legítimo");
        assert!(!is_skipped_file("DSC01234.JPG"));
    }

    /// Una carpeta llamada como un archivo excluido no se salta, y al
    /// revés. Son dos listas distintas y se consultan por separado.
    #[test]
    fn the_two_lists_do_not_bleed_into_each_other() {
        assert!(!is_skipped_dir("Thumbs.db"));
        assert!(!is_skipped_file("MISC"));
    }

    #[test]
    fn is_skipped_dispatches_on_kind() {
        let dir = PathBuf::from(r"E:\$RECYCLE.BIN");
        assert!(is_skipped(&dir, true));
        assert!(!is_skipped(&dir, false));

        let file = PathBuf::from(r"E:\DCIM\Thumbs.db");
        assert!(is_skipped(&file, false));
        assert!(!is_skipped(&file, true));
    }

    #[test]
    fn real_media_paths_survive() {
        for p in [
            r"E:\DCIM\100MSDCF\DSC01234.JPG",
            r"E:\PRIVATE\AVCHD\BDMV\STREAM\00000.MTS",
            r"E:\MP_ROOT\100ANV01\MAH00001.MP4",
        ] {
            assert!(!is_skipped(&PathBuf::from(p), false), "{p}");
        }
    }
}
