//! De dónde sale una miniatura: caché, foto, `.THM` o Windows.
//!
//! No sabe nada de URLs. Quien pide es `protocol::thumbs`.

use std::path::{Path, PathBuf};

use crate::cache::key::cache_key;
use crate::cache::store::ThumbCache;
use crate::error::CvError;
use crate::filesystem::paths;
use crate::media::thumbnail::{self, Shape};
use crate::media::formats::{self, MediaKind};
use crate::media::shell_thumb;

/// De dónde salen los píxeles.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Source {
    /// La imagen de verdad. Cuesta ~64 ms por foto de 16 Mpx.
    Full,
    /// La vista previa que la cámara dejó en el EXIF. Cuesta ~1 ms.
    ///
    /// Es la primera pasada de la cuadrícula: se lee la cabecera del
    /// archivo —20-30 KB de 6 MB— y se saca el JPEG de 160×120 del IFD1,
    /// **sin decodificar la imagen principal**. Ahí está el ahorro real:
    /// no es la E/S, es que la decodificación de entropía del flujo
    /// completo, que son 55 de los 64 ms, no llega a ocurrir.
    Preview,
}

/// Lo que pide una URL, ya validado.
pub struct ThumbRequest {
    pub path: PathBuf,
    pub target: u32,
    /// Cuadrada para la cuadrícula, entera para el visor. Ver `parse`.
    pub shape: Shape,
    pub source: Source,
}

/// Cuánto se lee del archivo para buscarle la vista previa.
///
/// El EXIF va al principio, siempre. En la Sony que se midió ocupa 21 KB
/// de un archivo de 6 MB; un cuarto de mega deja sitio de sobra para
/// cámaras que guardan vistas previas más grandes, y sigue siendo 25
/// veces menos que leer la foto entera.
///
/// Si la vista previa no cabe en este trozo no se busca más lejos: se
/// contesta 404 y la celda espera a la miniatura de verdad, que ya está
/// en camino. Es una primera pasada, no una garantía.
const PREVIEW_HEAD: usize = 256 * 1024;

/// La primera pasada de la cuadrícula: la vista previa del EXIF.
///
/// **No pasa por la caché de disco**, y es deliberado: son 2-3 KB que se
/// regeneran en un milisegundo, así que abrir el archivo de caché costaría
/// más que rehacerla, y guardarlas metería cientos de archivos diminutos
/// en un presupuesto de 512 MB pensado para otra cosa.
fn serve_preview(request: &ThumbRequest) -> Result<Vec<u8>, CvError> {
    use std::io::Read;

    let file = std::fs::File::open(&request.path)
        .map_err(|e| CvError::from_io(&request.path, &e))?;

    /* Solo la cabecera. Aquí está el ahorro: no leer los 6 MB significa
     * que la decodificación de entropía del flujo completo —55 de los 64
     * ms de una miniatura normal— ni siquiera se plantea. */
    let mut head = Vec::with_capacity(PREVIEW_HEAD);
    file.take(PREVIEW_HEAD as u64)
        .read_to_end(&mut head)
        .map_err(|e| CvError::from_io(&request.path, &e))?;

    thumbnail::generate_from_preview(&head, &request.path, request.target, request.shape)
}

/// Nivel 1 de la cascada (caché) y, si falla, el 2 o el 4 según qué sea.
pub fn serve(cache: &ThumbCache, request: &ThumbRequest) -> Result<Vec<u8>, CvError> {
    if request.source == Source::Preview {
        return serve_preview(request);
    }

    let metadata = std::fs::metadata(&request.path)
        .map_err(|e| CvError::from_io(&request.path, &e))?;

    let mtime = paths::modified_ms(&metadata).unwrap_or(0);

    let key_at = |target| cache_key(&request.path, mtime, metadata.len(), target, request.shape.is_whole());
    let key = key_at(request.target);
    sizes::note(request.target);

    if let Some(hit) = cache.get(&key) {
        return Ok(hit);
    }

    /* Una más grande ya hecha evita volver a leer la tarjeta: al pasar de L a M
     * la cuadrícula sale entera del disco del PC. */
    let bigger = sizes::above(request.target).into_iter().find_map(|target| cache.get(&key_at(target)));
    let bytes = match bigger.and_then(|big| {
        thumbnail::generate_from_bigger(&big, &request.path, request.target, request.shape).ok()
    }) {
        Some(bytes) => bytes,
        None => generate(&request.path, request.target, request.shape)?,
    };

    /* Que no se pueda guardar no invalida la miniatura: se sirve igual y
     * se regenerará la próxima vez. Un disco lleno hace la galería lenta,
     * no rota. */
    let _ = cache.put(&key, &bytes);

    Ok(bytes)
}

/// Los tamaños que se han pedido desde que arrancó el programa: son unos pocos
/// —los tres pasos y el panel— y dicen dónde buscar una miniatura mayor.
mod sizes {
    use std::sync::{Mutex, PoisonError};

    static SEEN: Mutex<Vec<u32>> = Mutex::new(Vec::new());
    const MAX: usize = 16;

    pub fn note(target: u32) {
        let mut seen = SEEN.lock().unwrap_or_else(PoisonError::into_inner);
        if !seen.contains(&target) && seen.len() < MAX {
            seen.push(target);
            seen.sort_unstable();
        }
    }

    /// Los bastante mayores como para que reducirlos dé una imagen nítida, del
    /// más cercano al más lejano.
    pub fn above(target: u32) -> Vec<u32> {
        let seen = SEEN.lock().unwrap_or_else(PoisonError::into_inner);
        seen.iter().copied().filter(|&size| size >= target + target / 3).collect()
    }
}

/// El nivel que toca según lo que sea el archivo.
///
/// Para un vídeo hay dos intentos. Primero el fotograma que saca Windows, el
/// del Explorador, que es grande y nítido. Si no puede, el `.THM` que dejó la
/// cámara al lado: 160×120, borroso en una celda, pero siempre es la imagen.
///
/// Si fallan los dos, sale por el 404 de siempre y el frontend prueba con el
/// fotograma de un `<video>`.
fn generate(path: &Path, target: u32, shape: Shape) -> Result<Vec<u8>, CvError> {
    if formats::kind_for_path(path) == MediaKind::Image {
        /* Sin el códec de HEIC, Windows puede tener aun así una miniatura. */
        return thumbnail::generate(path, target, shape).or_else(|error| {
            let image = shell_thumb::grab(path).map_err(|_| error)?;
            thumbnail::generate_from_image(&image, path, target, shape)
        });
    }
    match shell_thumb::grab(path) {
        Ok(image) => thumbnail::generate_from_image(&image, path, target, shape),
        Err(error) => match thumbnail::sidecar_for(path) {
            Some(sidecar) => thumbnail::generate_from_sidecar(&sidecar, target, shape),
            None => Err(error),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::{jpeg_of, TempRoot};

    /// La prueba es que el archivo ya no está: solo puede salir de la caché.
    #[test]
    fn a_smaller_size_comes_from_the_bigger_one_already_made() {
        let root = TempRoot::new("cascada");
        let cache = ThumbCache::new(root.path());
        let photo = root.file("DSC1.JPG", &jpeg_of(1600, 1200));
        let ask = |target| ThumbRequest { path: photo.clone(), target, shape: Shape::Whole, source: Source::Full };

        serve(&cache, &ask(900)).unwrap();
        let before = std::fs::metadata(&photo).unwrap();
        /* Mismo tamaño y fecha, otro contenido: leerlo daría error. */
        std::fs::write(&photo, vec![0; before.len() as usize]).unwrap();
        std::fs::File::options().write(true).open(&photo).unwrap().set_modified(before.modified().unwrap()).unwrap();

        let small = image::load_from_memory(&serve(&cache, &ask(300)).unwrap()).unwrap();
        assert_eq!((small.width(), small.height()), (300, 225));
    }

    #[test]
    fn a_raw_shows_the_photo_the_camera_put_inside() {
        let root = TempRoot::new("raw");
        let raw = [b"NOTIFF".as_slice(), &jpeg_of(160, 120), &[9; 500], &jpeg_of(2000, 1500)].concat();
        let path = root.file("IMG_0001.CR2", &raw);
        let thumb = generate(&path, 400, Shape::Whole).unwrap();
        let image = image::load_from_memory(&thumb).unwrap();
        assert_eq!((image.width(), image.height()), (400, 300));
        let full = crate::media::photo::developed(&path, &ThumbCache::new(root.path())).unwrap();
        assert_eq!(full, jpeg_of(2000, 1500), "sin recomprimir");
    }
}
