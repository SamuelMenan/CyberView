//! De dónde sale una miniatura: caché, foto, `.THM` o Windows.
//!
//! No sabe nada de URLs. Quien pide es `protocol::thumbs`.

use std::path::PathBuf;

use crate::cache::key::cache_key;
use crate::cache::store::ThumbCache;
use crate::error::{CvError, CvResult};
use crate::filesystem::paths;
use crate::media::thumbnail::{self, Shape};
use crate::media::formats::{self, MediaKind};
use crate::media::shell_thumb;
use crate::media::source::{self, Turn};

/// De dónde salen los píxeles.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Source {
    /// La imagen de verdad. Cuesta ~64 ms por foto de 16 Mpx.
    Full,
    /// La vista previa que la cámara dejó en el EXIF. Cuesta ~1 ms.
    ///
    /// Es la primera pasada de la cuadrícula: se lee la cabecera del
    /// archivo —128 KB de 6 MB— y se saca el JPEG de 160×120 del IFD1,
    /// **sin decodificar la imagen principal**. Ahí está el ahorro real:
    /// no es la E/S, es que la decodificación de entropía del flujo
    /// completo, que son 55 de los 64 ms, no llega a ocurrir.
    Preview,
    /// La copia mediana que muchas cámaras dejan dentro (`thumbnail::inner`).
    /// Nítida y casi inmediata, y solo de paso.
    Copy,
}

/// Lo que pide una URL, ya validado.
pub struct ThumbRequest {
    pub path: PathBuf,
    pub target: u32,
    /// Cuadrada para la cuadrícula, entera para el visor. Ver `parse`.
    pub shape: Shape,
    pub source: Source,
}

/// Cuánto se lee del archivo para buscarle lo que la cámara dejó dentro.
///
/// El EXIF y el índice de copias van al principio, y ningún segmento de un JPEG
/// pasa de 64 KB: con esto caben los dos. Si no están aquí no se busca más
/// lejos; la miniatura de verdad ya está en camino.
const HEAD: u64 = 128 * 1024;

/// Lo que se ve mientras llega la definitiva. `None` si no hay nada que
/// enseñar o si la definitiva ya está hecha.
///
/// **Nunca se guarda en disco**: lo que se guarda sale siempre de la original.
pub fn glimpse(cache: &ThumbCache, request: &ThumbRequest) -> CvResult<Option<Vec<u8>>> {
    let ThumbRequest { path, target, shape, .. } = request;
    if cache.has(&key_of(request)?.at(*target)) {
        return Ok(None);
    }
    /* El tamaño mayor lo pide el visor, a la vez que la original. */
    let turn = if *target == thumbnail::MAX_THUMB { Turn::Opening } else { Turn::Glimpse };
    let part = |offset, length| {
        source::read_part(path, offset, length, turn).map_err(|e| CvError::from_io(path, &e))
    };
    if request.source == Source::Preview {
        return Ok(thumbnail::generate_from_preview(&part(0, HEAD)?, path, *target, *shape).ok());
    }
    /* En un disco del PC la definitiva tarda lo mismo que esto. */
    if !source::is_card(path) && *target < thumbnail::MAX_THUMB {
        return Ok(None);
    }
    let head = part(0, HEAD)?;
    let Some((offset, length)) = thumbnail::copy_inside(&head, path) else {
        return Ok(None);
    };
    Ok(thumbnail::from_copy(&head, &part(offset, length)?, path, *target, *shape))
}

pub enum Lookup {
    Ready(Vec<u8>),
    /// No está, y con esta clave hay que guardarla.
    Missing(String),
}

/// Las claves de caché de una foto, según el tamaño.
fn key_of(request: &ThumbRequest) -> CvResult<Keys<'_>> {
    let metadata = std::fs::metadata(&request.path).map_err(|e| CvError::from_io(&request.path, &e))?;
    Ok(Keys { request, mtime: paths::modified_ms(&metadata).unwrap_or(0), length: metadata.len() })
}

struct Keys<'a> {
    request: &'a ThumbRequest,
    mtime: u64,
    length: u64,
}

impl Keys<'_> {
    fn at(&self, target: u32) -> String {
        cache_key(&self.request.path, self.mtime, self.length, target, self.request.shape.is_whole())
    }
}

/// Nivel 1 de la cascada: lo que ya está hecho.
pub fn look_up(cache: &ThumbCache, request: &ThumbRequest) -> CvResult<Lookup> {
    let keys = key_of(request)?;
    let key = keys.at(request.target);
    sizes::note(request.target);
    if let Some(hit) = cache.get(&key) {
        return Ok(Lookup::Ready(hit));
    }

    /* Una más grande ya hecha evita volver a leer la tarjeta: al pasar de L a M
     * la cuadrícula sale entera del disco del PC. */
    let bigger = sizes::above(request.target).into_iter().find_map(|target| cache.get(&keys.at(target)));
    let smaller = bigger.and_then(|big| {
        thumbnail::generate_from_bigger(&big, &request.path, request.target, request.shape).ok()
    });
    Ok(match smaller {
        Some(bytes) => {
            let _ = cache.put(&key, &bytes);
            Lookup::Ready(bytes)
        }
        None => Lookup::Missing(key),
    })
}

/// Lo traído del origen, todavía sin preparar.
pub enum Raw {
    Photo(Vec<u8>),
    Frame(image::DynamicImage),
    Sidecar(PathBuf),
}

/// Lo que de verdad cuesta en una tarjeta: traer la foto, o pedirle a Windows un
/// fotograma del vídeo.
///
/// Para un vídeo hay dos intentos. Primero el fotograma que saca Windows, el
/// del Explorador, que es grande y nítido. Si no puede, el `.THM` que dejó la
/// cámara al lado: 160×120, borroso en una celda, pero siempre es la imagen.
///
/// Si fallan los dos, sale por el 404 de siempre y el frontend prueba con el
/// fotograma de un `<video>`.
pub fn read(request: &ThumbRequest, turn: Turn) -> CvResult<Raw> {
    let path = &request.path;
    if formats::kind_for_path(path) == MediaKind::Image {
        return source::read_all(path, turn).map(Raw::Photo).map_err(|e| CvError::from_io(path, &e));
    }
    let _place = source::wait_for(path, turn);
    shell_thumb::grab(path)
        .map(Raw::Frame)
        .or_else(|error| thumbnail::sidecar_for(path).map(Raw::Sidecar).ok_or(error))
}

/// De lo leído a la miniatura definitiva, y a la caché.
pub fn finish(cache: &ThumbCache, key: &str, request: &ThumbRequest, raw: Raw) -> CvResult<Vec<u8>> {
    let ThumbRequest { path, target, shape, .. } = request;
    let bytes = match raw {
        /* Sin el códec de HEIC, Windows puede tener aun así una miniatura. */
        Raw::Photo(photo) => thumbnail::generate(&photo, path, *target, *shape).or_else(|error| {
            let image = shell_thumb::grab(path).map_err(|_| error)?;
            thumbnail::generate_from_image(&image, path, *target, *shape)
        })?,
        Raw::Frame(frame) => thumbnail::generate_from_image(&frame, path, *target, *shape)?,
        Raw::Sidecar(sidecar) => thumbnail::generate_from_sidecar(&sidecar, *target, *shape)?,
    };
    /* Que no se pueda guardar no invalida la miniatura: se sirve igual y
     * se regenerará la próxima vez. Un disco lleno hace la galería lenta,
     * no rota. */
    let _ = cache.put(key, &bytes);
    Ok(bytes)
}

/// Los tres pasos seguidos, para quien no tiene prisa.
pub fn serve(cache: &ThumbCache, request: &ThumbRequest, turn: Turn) -> CvResult<Vec<u8>> {
    match look_up(cache, request)? {
        Lookup::Ready(bytes) => Ok(bytes),
        Lookup::Missing(key) => finish(cache, &key, request, read(request, turn)?),
    }
}

/// Si ya está hecha, sin leerla.
pub fn is_ready(cache: &ThumbCache, request: &ThumbRequest) -> bool {
    key_of(request).is_ok_and(|keys| cache.has(&keys.at(request.target)))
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

        serve(&cache, &ask(900), Turn::Thumb).unwrap();
        let before = std::fs::metadata(&photo).unwrap();
        /* Mismo tamaño y fecha, otro contenido: leerlo daría error. */
        std::fs::write(&photo, vec![0; before.len() as usize]).unwrap();
        std::fs::File::options().write(true).open(&photo).unwrap().set_modified(before.modified().unwrap()).unwrap();

        let small = image::load_from_memory(&serve(&cache, &ask(300), Turn::Thumb).unwrap()).unwrap();
        assert_eq!((small.width(), small.height()), (300, 225));
    }

    #[test]
    fn a_raw_shows_the_photo_the_camera_put_inside() {
        let root = TempRoot::new("raw");
        let raw = [b"NOTIFF".as_slice(), &jpeg_of(160, 120), &[9; 500], &jpeg_of(2000, 1500)].concat();
        let path = root.file("IMG_0001.CR2", &raw);
        let request = ThumbRequest { path: path.clone(), target: 400, shape: Shape::Whole, source: Source::Full };
        let thumb = serve(&ThumbCache::new(root.path()), &request, Turn::Thumb).unwrap();
        let image = image::load_from_memory(&thumb).unwrap();
        assert_eq!((image.width(), image.height()), (400, 300));
        let full = crate::media::photo::developed(&path, &ThumbCache::new(root.path())).unwrap();
        assert_eq!(full, jpeg_of(2000, 1500), "sin recomprimir");
    }
}
