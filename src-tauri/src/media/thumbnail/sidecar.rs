//! El `.THM` que la cámara deja al lado de un vídeo.

use std::path::{Path, PathBuf};

/// Las extensiones del hermano, en el orden en que se prueban.
///
/// Windows no distingue mayúsculas, así que con una bastaría ahí; van las
/// dos porque las cámaras escriben `.THM` en mayúscula y una tarjeta leída
/// desde un sistema que sí distingue —o una copia hecha en uno— no tiene
/// por qué conservarla.
const SIDECAR_EXTENSIONS: &[&str] = &["THM", "thm"];

/// El JPEG hermano del vídeo, si la cámara lo dejó.
///
/// Nivel 2 de la cascada. Solo mira el nombre: `MOV001.AVI` → `MOV001.THM`
/// en la misma carpeta. No hay búsqueda ni heurística, porque es una
/// convención de las cámaras y no un parecido que haya que adivinar.
///
/// **Solo lee.** `is_file` y nada más, que es la invariante de la tarjeta
/// dicha en la función concreta.
pub fn sidecar_for(path: &Path) -> Option<PathBuf> {
    /* Un `.THM` no es hermano de sí mismo, y hace falta decirlo aquí.
     *
     * Comparar las dos rutas no vale: Windows no distingue mayúsculas, así
     * que `MOV001.THM` y `MOV001.thm` son el MISMO archivo con dos nombres
     * distintos, y la comparación diría que son hermanos. Sin esto, pedir
     * la miniatura de un `.thm` se serviría a sí mismo. */
    let ext = path.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase);
    if ext.is_none() || ext.as_deref() == Some("thm") {
        return None;
    }

    SIDECAR_EXTENSIONS
        .iter()
        .map(|e| path.with_extension(e))
        .find(|candidate| candidate.is_file())
}
