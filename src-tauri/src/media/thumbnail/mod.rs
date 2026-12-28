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

mod embedded;
mod fit;
mod scaled;
mod sidecar;
#[cfg(test)]
mod tests;

use std::io::Cursor;
use std::path::Path;

use image::DynamicImage;

use embedded::{apply_orientation, embedded_preview, read_orientation};
use fit::fit;
use scaled::scaled_jpeg;

use crate::error::{CvError, CvResult};
use crate::media::formats;

pub use sidecar::sidecar_for;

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
const JPEG_QUALITY: u8 = 90;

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
/// Aquí viven los niveles 4 y 3, **en ese orden**, y con el archivo leído
/// una sola vez: la vista previa del IFD1 sale del mismo buffer que la
/// imagen principal, así que no cuesta ni una lectura de disco.
///
/// El orden está invertido respecto a `PLAN.md` §8 a propósito. Ver
/// `embedded::embedded_preview`.
pub fn generate(path: &Path, target: u32, shape: Shape) -> CvResult<Vec<u8>> {
    if !formats::can_decode(path) {
        return Err(CvError::UnsupportedFormat { path: path.to_path_buf() });
    }

    let bytes = std::fs::read(path).map_err(|e| CvError::from_io(path, &e))?;

    /* El atajo: decodificar a escala reducida. Ver `scaled_jpeg`.
     *
     * Solo sirve para JPEG, que es lo que hay en una tarjeta de cámara, y
     * devuelve `None` en cuanto algo no encaja. Lo de abajo sigue siendo
     * el camino general. */
    if let Some(decoded) = scaled_jpeg(&bytes, target, shape) {
        let oriented = apply_orientation(decoded, read_orientation(&bytes));
        return encode_jpeg(&fit(&oriented, target, shape), path);
    }

    match decode_and_fit_bytes(&bytes, path, target, shape) {
        Ok(thumb) => Ok(thumb),

        /* Nivel 3: la imagen principal no se pudo decodificar —truncada,
         * con sectores malos— pero la cabecera sobrevivió. Hasta ahora
         * esto era una celda rota. Ampliada se ve mal; se ve, que es toda
         * la diferencia. */
        Err(error) => match decode_preview(&bytes, path, target, shape) {
            Some(thumb) => Ok(thumb),
            None => Err(error),
        },
    }
}

/// La vista previa del IFD1, servida a propósito y no como recurso.
///
/// La usa la primera pasada de la cuadrícula (`media/protocol.rs`), que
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
    encode_jpeg(&fit(&oriented, target, shape), path).ok()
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
/// formato real lo decide `image::load_from_memory` mirando los bytes, así
/// que un `.THM` que no fuera un JPEG fallaría igual que cualquier otra
/// cosa.
pub fn generate_from_sidecar(path: &Path, target: u32, shape: Shape) -> CvResult<Vec<u8>> {
    decode_and_fit(path, target, shape)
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
    encode_jpeg(&fit(image, target, shape), path)
}

fn decode_and_fit(path: &Path, target: u32, shape: Shape) -> CvResult<Vec<u8>> {
    let bytes = std::fs::read(path).map_err(|e| CvError::from_io(path, &e))?;
    decode_and_fit_bytes(&bytes, path, target, shape)
}

/// Lo mismo, con el archivo ya leído. `generate` lo necesita para no
/// leerlo dos veces: el nivel 3 sale del mismo buffer.
fn decode_and_fit_bytes(bytes: &[u8], path: &Path, target: u32, shape: Shape) -> CvResult<Vec<u8>> {
    /* Un archivo de 0 bytes o truncado no tumba nada: sale como
     * `unreadable` y la celda muestra miniatura de error (SPEC §8). El
     * `detail` guarda lo que dijo el decodificador, para el log. */
    let decoded = image::load_from_memory(bytes).map_err(|e| CvError::Unreadable {
        path: path.to_path_buf(),
        detail: Some(e.to_string()),
    })?;

    let oriented = apply_orientation(decoded, read_orientation(bytes));

    encode_jpeg(&fit(&oriented, target, shape), path)
}

fn encode_jpeg(image: &DynamicImage, path: &Path) -> CvResult<Vec<u8>> {
    let mut out = Cursor::new(Vec::new());

    /* A RGB8 antes de codificar: un PNG con alfa llega como RGBA y el
     * codificador JPEG lo rechaza. Sin esto, cada PNG con transparencia
     * saldría con miniatura de error. */
    let rgb = DynamicImage::ImageRgb8(image.to_rgb8());

    let encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, JPEG_QUALITY);
    rgb.write_with_encoder(encoder).map_err(|e| CvError::Unreadable {
        path: path.to_path_buf(),
        detail: Some(e.to_string()),
    })?;

    Ok(out.into_inner())
}
