//! Abrir una foto, sea del formato que sea.

use std::path::Path;

use image::DynamicImage;

use crate::cache::key::cache_key;
use crate::cache::store::ThumbCache;
use crate::error::{CvError, CvResult};
use crate::filesystem::paths;
use crate::media::source::{self, Turn};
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
    let turned = if formats::is_heic(path) { 1 } else { orientation(bytes, inside.map(|(jpeg, _)| jpeg)) };
    Ok(apply_orientation(image, turned))
}

/// La del archivo o, si por fuera no se entiende (RAF, CR3), la de su foto.
fn orientation(bytes: &[u8], inside: Option<&[u8]>) -> u32 {
    match read_orientation(bytes) {
        1 => inside.map_or(1, read_orientation),
        turned => turned,
    }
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

    let bytes = source::read_all(path, Turn::Original).map_err(|e| CvError::from_io(path, &e))?;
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::jpeg_of;

    /// El mismo JPEG con su etiqueta de orientación.
    fn turned(jpeg: &[u8], orientation: u8) -> Vec<u8> {
        let mut tiff = b"Exif\0\0II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0".to_vec();
        tiff.extend([orientation, 0, 0, 0, 0, 0, 0, 0]);
        let mut out = jpeg[..2].to_vec();
        out.extend([0xFF, 0xE1]);
        out.extend((tiff.len() as u16 + 2).to_be_bytes());
        out.extend(tiff);
        out.extend(&jpeg[2..]);
        out
    }

    #[test]
    fn a_raw_that_only_says_it_inside_stands_up_too() {
        let mut raw = b"FUJIFILMCCD-RAW ".to_vec();
        raw.extend(turned(&jpeg_of(1200, 900), 6));
        let image = decode(&raw, Path::new("DSCF0001.RAF"), Detail::Full).unwrap();
        assert_eq!((image.width(), image.height()), (900, 1200));
    }

    #[test]
    fn a_plain_photo_is_not_turned_twice() {
        let image = decode(&turned(&jpeg_of(1200, 900), 6), Path::new("DSC1.JPG"), Detail::Full).unwrap();
        assert_eq!((image.width(), image.height()), (900, 1200));
    }
}
