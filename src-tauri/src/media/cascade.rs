//! De dónde sale una miniatura: caché, foto, `.THM` o Windows.
//!
//! No sabe nada de URLs. Quien pide es `protocol::thumbs`.

use std::path::{Path, PathBuf};

use crate::cache::key::cache_key;
use crate::cache::store::ThumbCache;
use crate::error::CvError;
use crate::filesystem::paths;
use crate::media::thumbnail::{self, Shape};
use crate::media::{formats, shell_thumb};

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

    let key = cache_key(
        &request.path,
        mtime,
        metadata.len(),
        request.target,
        request.shape.is_whole(),
    );

    if let Some(hit) = cache.get(&key) {
        return Ok(hit);
    }

    let bytes = generate(&request.path, request.target, request.shape)?;

    /* Que no se pueda guardar no invalida la miniatura: se sirve igual y
     * se regenerará la próxima vez. Un disco lleno hace la galería lenta,
     * no rota. */
    let _ = cache.put(&key, &bytes);

    Ok(bytes)
}

/// El nivel que toca según lo que sea el archivo.
///
/// Una foto se decodifica (nivel 4). Un vídeo no: el crate `image` no
/// abre un MP4 y ffmpeg está descartado en `PLAN.md` §8. Para un vídeo
/// hay dos intentos, en este orden y por este motivo:
///
///   1. **el `.THM` hermano** — lo escribió la cámara, es un JPEG y no
///      hay que decodificar nada. Instantáneo y exacto.
///   2. **la miniatura del Shell** — la que enseña el Explorador. Cuesta
///      más (decodifica un fotograma de verdad, a veces con código de
///      terceros) pero cubre justo lo que el `.THM` no: los MP4 modernos,
///      que no traen hermano.
///
/// Si fallan los dos, no hay miniatura. Sale por el 404 de siempre, así
/// que el frontend lo ve igual que cualquier otro fallo y pasa al
/// siguiente nivel de SU cascada —el fotograma en un `<video>`— por su
/// cuenta.
fn generate(path: &Path, target: u32, shape: Shape) -> Result<Vec<u8>, CvError> {
    if formats::can_decode(path) {
        return thumbnail::generate(path, target, shape);
    }

    if let Some(sidecar) = thumbnail::sidecar_for(path) {
        return thumbnail::generate_from_sidecar(&sidecar, target, shape);
    }

    /* Y si no hay hermano, se le pregunta a Windows.
     *
     * Este nivel no estaba en `PLAN.md` §8 y lo puso el aparato de
     * verdad: la sonda del visor demostró que WebView2 abre estos `.MP4`,
     * los reproduce **con sonido** y deja `videoWidth` a cero — no sabe
     * decodificar la pista de imagen. Windows sí, y es la miniatura que
     * ya enseña el Explorador. Ver `shell_thumb`. */
    let image = shell_thumb::grab(path)?;
    thumbnail::generate_from_image(&image, path, target, shape)
}
