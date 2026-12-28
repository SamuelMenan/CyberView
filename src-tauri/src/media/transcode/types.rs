//! Leer y completar tipos de medio, y dar nombre a los fallos.

use std::path::Path;

use windows::Win32::Media::MediaFoundation::*;

use crate::error::{CvError, CvResult};

/// El error, **con el paso donde ocurrió**.
///
/// La etiqueta no es cosmética. Esta tubería tiene seis sitios muy
/// distintos donde romperse —abrir el archivo, enumerar las pistas,
/// negociar el tipo de imagen, el de sonido, montar el codificador,
/// el bucle y el cierre— y el HRESULT solo dice QUÉ pasó, nunca
/// DÓNDE. Sin el paso, `0x80004005` es una moneda al aire entre
/// "este códec no lo tiene el sistema" y "esta máquina no sabe
/// codificar H.264", que llevan a sitios opuestos.
///
/// Va en el `detail`, que es el campo que NO se le enseña al usuario
/// (`CLAUDE.md`): viaja al log y al panel de diagnóstico.
pub(super) fn failed_at(step: &str, path: &Path, detail: impl ToString) -> CvError {
    CvError::Unreadable {
        path: path.to_path_buf(),
        detail: Some(format!("{step}: {}", detail.to_string())),
    }
}

/* ── Completar los tipos de entrada ──────────────────────────────────
 *
 * # Por qué no se le pasa al escritor lo que devuelve el lector
 *
 * Porque le falta algo, y cuando falta el escritor no dice cuál:
 * `BeginWriting` responde `MF_E_ATTRIBUTENOTFOUND` (`0xC00D36D5`) y ahí
 * se acaba la conversación. Fue el primer fallo real contra un archivo
 * de cámara, y es un clásico de esta API: el tipo que entrega el lector
 * describe lo que ÉL va a producir, y el codificador H.264 exige unos
 * cuantos atributos más —cadencia, entrelazado, relación de aspecto—
 * que un MP4 antiguo puede no declarar en ninguna parte.
 *
 * Así que se copia el tipo entero y se rellenan los huecos. Solo los
 * huecos: lo que el lector sí declara manda, porque él sabe lo que va a
 * entregar y nosotros estamos adivinando. */

/// Copia un tipo de medio para poder completarlo sin tocar el del
/// lector, que es suyo y lo puede estar usando.
pub(super) fn clone_type(from: &IMFMediaType, path: &Path) -> CvResult<IMFMediaType> {
    // SAFETY: crea un tipo vacío y le vuelca todos los atributos.
    let copy = unsafe { MFCreateMediaType() }.map_err(|e| failed_at("tipo", path, e))?;
    unsafe { from.CopyAllItems(&copy) }.map_err(|e| failed_at("tipo", path, e))?;
    Ok(copy)
}

/// Pone el atributo **solo si no estaba**.
pub(super) fn ensure_pair(media: &IMFMediaType, key: *const windows::core::GUID, high: u32, low: u32) {
    if get_pair(media, key).is_none() {
        // SAFETY: clave constante, valor por valor.
        let _ = unsafe { media.SetUINT64(key, pack(high, low)) };
    }
}

pub(super) fn ensure_u32(media: &IMFMediaType, key: *const windows::core::GUID, value: u32) {
    // SAFETY: si ya está, no se toca.
    if unsafe { media.GetUINT32(key) }.is_err() {
        let _ = unsafe { media.SetUINT32(key, value) };
    }
}

/* ── Herramientas pequeñas ────────────────────────────────────────── */

/// Un GUID envuelto, solo para poder escribir la tabla de `media_type`
/// sin repetir tres líneas por atributo.
pub(super) struct Guid(pub(super) windows::core::GUID);

pub(super) fn media_type(
    pairs: &[(&windows::core::GUID, Guid)],
    path: &Path,
) -> CvResult<IMFMediaType> {
    // SAFETY: crea un tipo vacío.
    let media = unsafe { MFCreateMediaType() }.map_err(|e| failed_at("tipo", path, e))?;
    for (key, value) in pairs {
        // SAFETY: claves y valores son constantes de la plataforma.
        unsafe { media.SetGUID(*key, &value.0) }.map_err(|e| failed_at("tipo", path, e))?;
    }
    Ok(media)
}

/* `MFSetAttributeSize`, `MFGetAttributeSize` y sus gemelos de ratio
 * son funciones **inline** de `mfapi.h`: no se exportan de ninguna
 * DLL, así que no existen en el crate y hay que escribirlas. No es
 * ninguna proeza — el formato está documentado y es el mismo para el
 * tamaño, la cadencia y la relación de aspecto: dos `u32`
 * empaquetados en un `u64`, el primero arriba. */
fn pack(high: u32, low: u32) -> u64 {
    (u64::from(high) << 32) | u64::from(low)
}

fn unpack(value: u64) -> (u32, u32) {
    ((value >> 32) as u32, (value & 0xFFFF_FFFF) as u32)
}

pub(super) fn set_pair(
    media: &IMFMediaType,
    key: *const windows::core::GUID,
    high: u32,
    low: u32,
    path: &Path,
) -> CvResult<()> {
    // SAFETY: clave constante y valor por valor.
    unsafe { media.SetUINT64(key, pack(high, low)) }.map_err(|e| failed_at("tipo", path, e))
}

pub(super) fn get_pair(media: &IMFMediaType, key: *const windows::core::GUID) -> Option<(u32, u32)> {
    // SAFETY: clave constante; devuelve por valor o error.
    let packed = unsafe { media.GetUINT64(key) }.ok()?;
    Some(unpack(packed))
}

pub(super) fn set_size(media: &IMFMediaType, width: u32, height: u32, path: &Path) -> CvResult<()> {
    set_pair(media, &MF_MT_FRAME_SIZE, width, height, path)
}

pub(super) fn size_of(media: &IMFMediaType) -> Option<(u32, u32)> {
    let (width, height) = get_pair(media, &MF_MT_FRAME_SIZE)?;
    (width > 0 && height > 0).then_some((width, height))
}
