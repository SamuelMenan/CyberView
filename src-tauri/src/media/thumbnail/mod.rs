//! Generar una miniatura a partir del archivo original.
//!
//! De la cascada de cuatro niveles de `PLAN.md` §8 aquí están el 1, el 2
//! y el 4: caché en disco, `.THM` hermano y decodificación completa. El
//! nivel 3 (JPEG embebido en el IFD1 del EXIF) es una optimización sobre
//! este mismo camino y entra después — es el que hace que la galería se
//! sienta instantánea, pero sin el 4 no hay nada que reemplazar.
//!
//! El nivel 2 es el único que existe por el VÍDEO. Un MP4 no lo puede
//! decodificar el crate `image`, y ffmpeg está descartado en `PLAN.md` §8
//! (multiplicaría por diez el instalador). Lo que sí hay es el JPEG de
//! 160×120 que la cámara escribió al lado: `MOV001.AVI` + `MOV001.THM`.
//! Para las compactas de los 2000, que son el objetivo de este programa,
//! esa es LA miniatura del vídeo.
//!
//! De este módulo solo salen bytes JPEG. No decide dónde se guardan ni
//! quién los pide.

pub(crate) mod embedded;
mod fit;
mod inner;
mod sidecar;
#[cfg(test)]
mod tests;

use std::path::Path;

use image::DynamicImage;

use embedded::{apply_orientation, embedded_preview, read_orientation};
use fit::fit;

use crate::error::{CvError, CvResult};
use crate::media::wic::Detail;
use crate::media::{formats, photo, wic};

pub use sidecar::sidecar_for;
#[cfg(test)]
pub(crate) use inner::with_copy;

/// `PLAN.md` §8 fija 82. Se sube a 90 a la vista de cómo se veía.
///
/// El razonamiento del 82 vale para fotos —un cielo tolera bien la
/// cuantización— pero la biblioteca también enseña capturas y fotos con
/// texto o rótulos, y ahí el 82 se lleva por delante los bordes finos.
/// El coste es caché: a 90 un cuadrado de 448px pasa de ~45 KB a ~70 KB,
/// y el presupuesto son 512 MB.
///
/// El croma NO se submuestrea: el encoder de `image` usa `h:1, v:1` en
/// los tres componentes, o sea 4:4:4. Se comprobó en su fuente antes de
/// tocar este número, porque un 4:2:0 habría sido la causa más probable
/// y subir la calidad no lo habría arreglado.
///
/// Y a 93 desde que la decodificación cuesta la mitad: en una pantalla densa
/// el 90 todavía dejaba grano alrededor de los bordes finos.
const JPEG_QUALITY: u8 = 93;

/// Para lo que se ve un instante: a este tamaño no se distingue, y tarda menos.
const PASSING_QUALITY: u8 = 85;

/// Cuánto más grande que el objetivo se decodifica, en fracción.
///
/// El códec reduce promediando bloques, que es rápido y algo blando; el último
/// tramo lo hace Lanczos, que es el que da la nitidez. Con el tamaño casi justo
/// no le quedaba nada que afinar.
const MARGIN: (u32, u32) = (3, 2);

/// El tamaño se pide **en píxeles exactos**, dentro de un rango.
///
/// # Por qué un rango y no una lista de pasos
///
/// Porque cualquier paso que no coincida con la caja obliga al navegador
/// a reescalar, y reescalar ablanda. Una celda de 256 unidades de diseño
/// con `--cv-scale: 1.75` mide 448px; el paso más cercano por arriba era
/// 512, así que el navegador reducía 1,14× con filtro bilineal. Poco,
/// pero visible, y **encadenado con la compresión** es justo lo que se
/// veía como "baja calidad".
///
/// Pidiendo el tamaño exacto la correspondencia es 1:1 y no hay
/// resampleado ninguno. El rango sigue acotando el daño: el tamaño llega
/// por URL, y sin validar un `…/99999/…` pediría redimensionar a
/// 99999px. El techo cubre una celda grande en una pantalla al 200 %
/// (256 × 1,75 × 2 = 896) con holgura.
///
/// Ojo: unidades de diseño **no** son píxeles. El toolbar habla de
/// 128/192/256 unidades; cuántos píxeles son eso lo decide `--cv-scale`
/// y la densidad de la pantalla, y lo calcula el frontend.
pub const MIN_THUMB: u32 = 64;
pub const MAX_THUMB: u32 = 2048;

pub fn is_valid_size(target: u32) -> bool {
    (MIN_THUMB..=MAX_THUMB).contains(&target)
}

/// Cómo encaja la imagen en el tamaño pedido.
///
/// Son dos consumidores con dos necesidades opuestas, y por eso no puede
/// haber una sola forma:
///
/// - La **cuadrícula** dibuja cuadrados (`aspect-ratio: 1` con
///   `object-fit: cover`), así que el recorte va a ocurrir igual; hacerlo
///   aquí lo hace bien una vez y ahorra los píxeles que no se ven.
/// - El **visor** enseña el fotograma de un vídeo que no se puede
///   decodificar, y ahí recortar es mentir sobre el encuadre: se pierde
///   casi la mitad del ancho de un 16:9.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Shape {
    /// Cuadrado recortado al centro.
    Square,
    /// Entera, escalada para caber. Nunca amplía.
    Whole,
}

impl Shape {
    /// Para la clave de caché: dos formas del mismo archivo al mismo
    /// tamaño son dos imágenes distintas y no pueden compartir entrada.
    pub fn is_whole(self) -> bool {
        matches!(self, Self::Whole)
    }
}

/// Decodifica, rota y redimensiona. Devuelve JPEG.
///
/// `bytes` es la foto entera: si la imagen principal no se puede
/// abrir —truncada, con sectores malos— la vista previa que la cámara dejó en
/// la cabecera sale del mismo buffer. Ampliada se ve mal; se ve, que es toda
/// la diferencia con una celda rota.
pub fn generate(bytes: &[u8], path: &Path, target: u32, shape: Shape) -> CvResult<Vec<u8>> {
    if formats::kind_for_path(path) != formats::MediaKind::Image {
        return Err(CvError::UnsupportedFormat { path: path.to_path_buf() });
    }
    decode_and_fit(bytes, path, target, shape)
        .or_else(|error| decode_preview(bytes, path, target, shape).ok_or(error))
}

/// La vista previa del IFD1, servida a propósito y no como recurso.
///
/// La usa la primera pasada de la cuadrícula (`media/cascade.rs`), que
/// pasa solo la **cabecera** del archivo: ni siquiera se ha leído la
/// imagen principal, así que aquí no hay nada que decodificar salvo un
/// JPEG de 160×120.
///
/// Sale borrosa en una celda de 256, y es correcto: o está eso, o está el
/// hueco gris hasta que llegue la buena. Como imagen final no valdría —de
/// eso va la nota de `embedded_preview`— pero como primer fotograma no
/// compite con nada.
pub fn generate_from_preview(
    head: &[u8],
    path: &Path,
    target: u32,
    shape: Shape,
) -> CvResult<Vec<u8>> {
    decode_preview(head, path, target, shape)
        .ok_or_else(|| CvError::UnsupportedFormat { path: path.to_path_buf() })
}

/// La vista previa del IFD1, como último recurso.
fn decode_preview(bytes: &[u8], path: &Path, target: u32, shape: Shape) -> Option<Vec<u8>> {
    let preview = embedded_preview(bytes)?;
    let decoded = image::load_from_memory(&preview).ok()?;
    let oriented = apply_orientation(decoded, read_orientation(bytes));
    encode_jpeg(&fit(&oriented, target, shape), path, JPEG_QUALITY).ok()
}

/// Dónde está la copia mediana, si la cámara dejó una que valga: la misma foto,
/// con el mismo encuadre y colores normales. Basta con la cabecera.
pub fn copy_inside(head: &[u8], path: &Path) -> Option<(u64, u64)> {
    let usable = !formats::is_raw(path) && embedded::has_plain_colours(head);
    inner::find(head).filter(|_| usable)
}

/// Lo que se ve mientras llega la definitiva, hecho con la copia mediana.
///
/// Más grande que la copia no se hace nada: se da **tal cual**, que es lo que
/// pide el visor. `None` si encuadra distinto que la foto, porque el cambio a
/// la definitiva daría un salto.
pub fn from_copy(head: &[u8], copy: &[u8], path: &Path, target: u32, shape: Shape) -> Option<Vec<u8>> {
    let (width, height) = wic::dimensions(copy)?;
    if !same_framing(wic::dimensions(head)?, (width, height)) {
        return None;
    }
    let turned = read_orientation(head);
    if turned == 1 && target >= width.max(height) && shape.is_whole() {
        return Some(copy.to_vec());
    }
    let detail = Detail::AtLeast { target: target.min(width.max(height)), shorter_side: !shape.is_whole() };
    let image = apply_orientation(photo::open(copy, detail).ok()?, turned);
    encode_jpeg(&fit(&image, target, shape), path, PASSING_QUALITY).ok()
}

/// Con un píxel de redondeo de margen.
fn same_framing((aw, ah): (u32, u32), (bw, bh): (u32, u32)) -> bool {
    let (across, down) = (u64::from(aw) * u64::from(bh), u64::from(bw) * u64::from(ah));
    across.abs_diff(down) <= u64::from(aw.max(ah))
}

/// Lo mismo, pero sin el filtro de extensión.
///
/// Para el `.THM`, que es un JPEG con una extensión que **a propósito** no
/// está en ninguna de las dos listas de `formats.rs`: si estuviera, la
/// cuadrícula enseñaría cada vídeo dos veces, una como vídeo y otra como
/// foto de 160×120.
///
/// Saltarse el filtro no abre ninguna puerta. El filtro protege contra una
/// RUTA elegida por la página, y aquí la ruta no la elige nadie: sale de
/// `sidecar_for`, que solo cambia la extensión de un vídeo ya validado. El
/// formato real lo decide el decodificador mirando los bytes, así
/// que un `.THM` que no fuera un JPEG fallaría igual que cualquier otra
/// cosa.
pub fn generate_from_sidecar(path: &Path, target: u32, shape: Shape) -> CvResult<Vec<u8>> {
    let bytes = std::fs::read(path).map_err(|e| CvError::from_io(path, &e))?;
    decode_and_fit(&bytes, path, target, shape)
}

/// Desde otra miniatura más grande del mismo archivo, que ya está derecha.
pub fn generate_from_bigger(bigger: &[u8], path: &Path, target: u32, shape: Shape) -> CvResult<Vec<u8>> {
    let image = photo::open(bigger, Detail::Full)
        .map_err(|detail| CvError::Unreadable { path: path.to_path_buf(), detail: Some(detail) })?;
    encode_jpeg(&fit(&image, target, shape), path, JPEG_QUALITY)
}

/// El mismo final del camino para una imagen que ya viene decodificada.
///
/// La usa `shell_thumb`, que no lee un archivo: le pide el fotograma a
/// Windows y recibe píxeles. Lo que sigue —encajar en el cuadrado y
/// codificar a JPEG— es idéntico, y tenerlo dos veces sería tener dos
/// miniaturas con recortes distintos.
///
/// No se aplica orientación: esto no viene de un EXIF, viene ya derecho.
pub fn generate_from_image(
    image: &DynamicImage,
    path: &Path,
    target: u32,
    shape: Shape,
) -> CvResult<Vec<u8>> {
    encode_jpeg(&fit(image, target, shape), path, JPEG_QUALITY)
}

fn decode_and_fit(bytes: &[u8], path: &Path, target: u32, shape: Shape) -> CvResult<Vec<u8>> {
    /* Solo los píxeles que hacen falta. Al recortar un cuadrado manda el lado
     * corto; al encajar la imagen entera, el largo. */
    let detail = Detail::AtLeast {
        target: target.saturating_mul(MARGIN.0).div_ceil(MARGIN.1),
        shorter_side: !shape.is_whole(),
    };
    let image = photo::decode(bytes, path, detail)?;
    encode_jpeg(&fit(&image, target, shape), path, JPEG_QUALITY)
}

pub(crate) fn encode_jpeg(image: &DynamicImage, path: &Path, quality: u8) -> CvResult<Vec<u8>> {
    let mut out = Vec::new();
    let encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality);
    /* A RGB8 antes de codificar: el codificador rechaza el alfa. */
    let written = match image {
        DynamicImage::ImageRgb8(rgb) => rgb.write_with_encoder(encoder),
        other => other.to_rgb8().write_with_encoder(encoder),
    };
    written.map_err(|e| CvError::Unreadable {
        path: path.to_path_buf(),
        detail: Some(e.to_string()),
    })?;
    Ok(out)
}
