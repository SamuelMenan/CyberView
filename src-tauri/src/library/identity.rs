//! Reconocer un archivo aunque cambie de sitio.

use std::path::Path;

use crate::filesystem::paths;

const HOUR_MS: u64 = 60 * 60 * 1000;

/// FAT guarda la hora de dos en dos segundos.
const FAT_STEP_MS: u64 = 2000;

/// La misma foto da la misma clave en otra letra de unidad, en otro lector y
/// ya copiada en el PC: por eso no entra la ruta.
///
/// De la fecha solo cuentan minutos y segundos. Una tarjeta guarda la hora
/// local sin decir de qué zona es, así que al cambiar el horario de verano
/// Windows desplaza todas las fechas una hora justa.
pub fn key(file_name: &str, size: u64, modified: Option<u64>) -> String {
    let mut hasher = blake3::Hasher::new();
    hasher.update(file_name.to_lowercase().as_bytes());
    hasher.update(b"\0");
    hasher.update(&size.to_le_bytes());
    hasher.update(&(modified.unwrap_or(0) % HOUR_MS / FAT_STEP_MS).to_le_bytes());
    hasher.finalize().to_hex()[..20].to_string()
}

/// La de un archivo que está en el disco.
pub fn of(path: &Path) -> Option<String> {
    let metadata = std::fs::metadata(path).ok()?;
    let name = path.file_name()?.to_string_lossy();
    Some(key(&name, metadata.len(), paths::modified_ms(&metadata)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_survives_a_new_time_zone_and_the_card_clock() {
        let taken = Some(1_300_000_123_000);
        let base = key("DSC01234.JPG", 5_000_000, taken);
        assert_eq!(base, key("dsc01234.jpg", 5_000_000, taken.map(|t| t + HOUR_MS)));
        assert_eq!(base, key("DSC01234.JPG", 5_000_000, taken.map(|t| t - t % 2000)));
    }

    #[test]
    fn different_photos_do_not_share_it() {
        let base = key("DSC01234.JPG", 5_000_000, Some(4_000));
        assert_ne!(base, key("DSC01235.JPG", 5_000_000, Some(4_000)));
        assert_ne!(base, key("DSC01234.JPG", 5_000_001, Some(4_000)));
        assert_ne!(base, key("DSC01234.JPG", 5_000_000, Some(9_000)));
    }
}
