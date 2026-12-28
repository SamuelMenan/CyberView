//! Abrir una foto, sea del formato que sea.

use std::path::Path;

use image::DynamicImage;

use crate::cache::key::cache_key;
use crate::cache::store::ThumbCache;
use crate::error::{CvError, CvResult};
use crate::filesystem::paths;
use crate::media::thumbnail::embedded::{apply_orientation, read_orientation};
use crate::media::thumbnail::encode_jpeg;
use crate::media::wic::Detail;
use crate::media::{formats, raw, shell_thumb, wic};

/// Con menos que esto, la foto de dentro de un RAW es una miniatura y
/// compensa revelarlo si Windows sabe.
const GOOD_ENOUGH: u32 = 1000;

/// Al convertir para el visor no se nota la compresión.
const DEVELOPED_QUALITY: u8 = 95;

/// La clave de caché de una foto convertida: no es una miniatura de ningún tamaño.
const DEVELOPED: u32 = 0;

/// Los píxeles, ya derechos.
pub fn decode(bytes: &[u8], path: &Path, detail: Detail) -> CvResult<DynamicImage> {
    let inside = formats::is_raw(path).then(|| raw::largest_jpeg(bytes)).flatten();
    let developed = match inside {
        Some((jpeg, long)) if long >= GOOD_ENOUGH => open(jpeg, detail),
        Some((jpeg, _)) => open(bytes, detail).or_else(|_| open(jpeg, detail)),
        None => open(bytes, detail),
    };
    let image = developed.map_err(|detail| CvError::Unreadable {
        path: path.to_path_buf(),
        detail: Some(detail),
    })?;
    /* El códec de HEIC ya entrega la foto girada. */
    let turned = if formats::is_heic(path) { 1 } else { read_orientation(bytes) };
    Ok(apply_orientation(image, turned))
}

/// Windows primero, por velocidad y porque abre más; si no puede, el crate
/// `image`, que es más tolerante con un archivo dañado.
pub fn open(bytes: &[u8], detail: Detail) -> Result<DynamicImage, String> {
    match wic::decode(bytes, detail) {
        Some(image) => Ok(image),
        None => image::load_from_memory(bytes).map_err(|e| e.to_string()),
    }
}

/// La foto entera en un JPEG que el visor sepa enseñar. Solo para los formatos
/// que un navegador no abre.
pub fn developed(path: &Path, cache: &ThumbCache) -> CvResult<Vec<u8>> {
    let metadata = std::fs::metadata(path).map_err(|e| CvError::from_io(path, &e))?;
    let mtime = paths::modified_ms(&metadata).unwrap_or(0);
    let key = cache_key(path, mtime, metadata.len(), DEVELOPED, true);
    if let Some(ready) = cache.get(&key) {
        return Ok(ready);
    }

    let bytes = std::fs::read(path).map_err(|e| CvError::from_io(path, &e))?;
    /* La de dentro tal cual, sin recomprimir, siempre que no haya que girarla. */
    if formats::is_raw(path) && read_orientation(&bytes) == 1 {
        if let Some((jpeg, long)) = raw::largest_jpeg(&bytes) {
            if long >= GOOD_ENOUGH {
                return Ok(jpeg.to_vec());
            }
        }
    }
    /* Sin códec queda la miniatura del Explorador: pequeña, pero la foto. */
    let image = decode(&bytes, path, Detail::Full).or_else(|error| shell_thumb::grab(path).map_err(|_| error))?;
    let jpeg = encode_jpeg(&image, path, DEVELOPED_QUALITY)?;
    let _ = cache.put(&key, &jpeg);
    Ok(jpeg)
}
