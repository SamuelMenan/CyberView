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

use std::io::Cursor;
use std::path::{Path, PathBuf};

use image::imageops::FilterType;
use image::DynamicImage;

use crate::error::{CvError, CvResult};
use crate::media::formats;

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

/// Decodifica, rota y redimensiona. Devuelve JPEG.
///
/// Aquí viven los niveles 4 y 3, **en ese orden**, y con el archivo leído
/// una sola vez: la vista previa del IFD1 sale del mismo buffer que la
/// imagen principal, así que no cuesta ni una lectura de disco.
///
/// El orden está invertido respecto a `PLAN.md` §8 a propósito. Ver
/// [`embedded_preview`].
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

/// Decodifica un JPEG **a escala reducida**, en el dominio DCT.
///
/// # Por qué existe
///
/// Una foto de una compacta moderna son 4608×3456 = 15,9 megapíxeles, y
/// de ella se quiere un cuadrado de 256. Decodificar los 15,9 millones
/// para tirar el 99,6 % costaba **245 ms por foto**, medidos con release
/// y la caché del sistema caliente; con 356 fotos son 87 segundos de CPU
/// que ahogan al hilo que pinta la interfaz.
///
/// El decodificador JPEG puede saltarse ese trabajo: pidiendo 1/8 devuelve
/// 576×432 sin reconstruir el resto. `PLAN.md` §8 lo llamaba "escalado
/// DCT" y lo dejó condicionado a una medición que ya está hecha.
///
/// El crate `image` no puede: decodifica con `zune-jpeg`, que no expone
/// nada parecido. De ahí `jpeg-decoder` en §4.
///
/// # Cuándo devuelve `None`
///
/// Siempre que haya la menor duda, porque quien llama tiene un camino
/// general que funciona:
///
/// - no es un JPEG;
/// - el decodificador falla (lo reintenta `image`, que a veces es más
///   tolerante, y si también falla queda la vista previa del IFD1);
/// - los píxeles no son RGB de 8 bits. Un JPEG en escala de grises o en
///   CMYK —los escanea alguna cámara de gama alta— saldría con los
///   colores cambiados, y una miniatura de color equivocado es peor que
///   una miniatura lenta.
///
/// # El tamaño que se pide, y la trampa que tiene
///
/// El decodificador elige la escala con un `||`, no con un `&&`: se queda
/// con la primera que cumpla lo pedido **en alguna** de las dos
/// dimensiones. Para una foto normal da igual —a 1/8, una de 4608×3456
/// sale 576×432 y las dos pasan— pero para una panorámica no.
///
/// Una panorámica de barrido de esta misma Sony son 7152×1080. Pidiendo
/// 256 devolvería 894×135: el ancho sobra y **el alto se queda en la
/// mitad de lo necesario**, y como el recorte cuadrado manda sobre el
/// lado corto, la miniatura habría que ampliarla. Borrosa, y cacheada
/// borrosa.
///
/// Así que se comprueba antes de decodificar. `scale()` solo fija el
/// tamaño de salida, no decodifica nada, así que rechazar aquí no
/// desperdicia trabajo: el camino general se encarga y sale bien.
fn scaled_jpeg(bytes: &[u8], target: u32, shape: Shape) -> Option<DynamicImage> {
    let mut decoder = jpeg_decoder::Decoder::new(Cursor::new(bytes));

    /* `read_info` antes de `scale` para saber el tamaño nativo. Un
     * archivo que no es JPEG muere aquí, que es lo que se quiere. */
    decoder.read_info().ok()?;
    let native = decoder.info()?;

    let asked = u16::try_from(target).ok()?;

    /* Lo que hay que PEDIR para que salga lo que hace falta.
     *
     * El decodificador compara con un `||`, así que en la práctica decide
     * mirando el lado LARGO: en cuanto ese llega a lo pedido, se queda con
     * esa escala. Para encajar la imagen entera eso es justo lo correcto.
     * Para recortar un cuadrado no, porque ahí manda el lado corto.
     *
     * Así que en el caso del cuadrado se pide, a lo largo, lo que
     * proporcionalmente equivale a querer `target` a lo corto. Con una
     * foto 4:3 de 2048×1536 y objetivo 256, pedir 256 devolvía 256×192
     * —el alto corto— y pidiendo 342 devuelve 512×384, que sí sirve. */
    let requested = match shape {
        Shape::Whole => asked,
        Shape::Square => {
            let long = native.width.max(native.height) as u32;
            let short = native.width.min(native.height).max(1) as u32;
            u16::try_from(target.saturating_mul(long).div_ceil(short)).unwrap_or(u16::MAX)
        }
    };

    let (width, height) = decoder
        .scale(requested.min(native.width), requested.min(native.height))
        .ok()?;

    /* El lado que decide: el corto si se va a recortar un cuadrado, el
     * largo si se va a encajar la imagen entera. */
    let deciding = |w: u16, h: u16| match shape {
        Shape::Square => w.min(h),
        Shape::Whole => w.max(h),
    };

    /* Si la foto ya era más pequeña que el objetivo, no hay nada que
     * exigir: se sirve a su tamaño y no se amplía, que es la regla de
     * siempre. Lo que no vale es que el ESCALADO se quede corto teniendo
     * el original de sobra. */
    if deciding(width, height) < asked && deciding(native.width, native.height) >= asked {
        return None;
    }

    let pixels = decoder.decode().ok()?;

    /* El formato se consulta DESPUÉS de decodificar: `info()` lo deduce
     * del frame, y el frame no está completo hasta entonces. */
    if decoder.info()?.pixel_format != jpeg_decoder::PixelFormat::RGB24 {
        return None;
    }

    let buffer = image::RgbImage::from_raw(u32::from(width), u32::from(height), pixels)?;
    Some(DynamicImage::ImageRgb8(buffer))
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

fn fit(image: &DynamicImage, target: u32, shape: Shape) -> DynamicImage {
    match shape {
        Shape::Square => resize_to_square(image, target),
        Shape::Whole => resize_whole(image, target),
    }
}

/// Entera dentro de un cuadrado de `target`, sin recortar y sin ampliar.
///
/// Lo segundo importa tanto como lo primero: la miniatura que saca Windows
/// de un vídeo puede venir pequeña, y estirarla aquí solo cambiaría una
/// imagen pequeña y nítida por una grande y blanda. Que la agrande el
/// navegador si le hace falta, o mejor, que no le haga falta.
fn resize_whole(image: &DynamicImage, target: u32) -> DynamicImage {
    let (w, h) = (image.width(), image.height());
    let long = w.max(h);
    if w == 0 || h == 0 || long <= target {
        return image.clone();
    }

    let scale = target as f32 / long as f32;
    let width = ((w as f32 * scale).round() as u32).max(1);
    let height = ((h as f32 * scale).round() as u32).max(1);
    image.resize_exact(width, height, FilterType::Lanczos3)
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

/// Redimensiona y recorta a un **cuadrado** de `target`.
///
/// # Por qué cuadrado, y no al lado largo como dice `PLAN.md` §8
///
/// Porque la celda ya recorta. `GalleryCell` dibuja la miniatura en una
/// caja `aspect-ratio: 1` con `object-fit: cover`, así que el recorte
/// ocurre igual; la única pregunta es dónde.
///
/// Y hacerlo al lado largo garantiza una imagen blanda. Una foto 4:3
/// pedida a 512 sale 512×384, y para cubrir un cuadrado de 512 el
/// navegador tiene que estirar ese 384 hasta 512: un 33 % de ampliación
/// que **no se arregla subiendo el paso**, porque la proporción no
/// cambia. Escalar por el lado corto lo quita de raíz y además sale más
/// barato en bytes: se guardan los píxeles que se ven, no los que se
/// recortan.
///
/// Nunca amplía. Si el lado corto no llega al objetivo —un `.THM` de
/// 160×120 pedido a 512— se recorta al cuadrado que dé de sí, y la celda
/// lo estira como haría de todas formas.
fn resize_to_square(image: &DynamicImage, target: u32) -> DynamicImage {
    let (w, h) = (image.width(), image.height());
    if w == 0 || h == 0 {
        return image.clone();
    }

    let short = w.min(h);
    let side = target.min(short).max(1);

    // Escalar por el lado CORTO: el largo se pasa, y lo que se pasa es
    // justo lo que el recorte se lleva.
    let scale = side as f32 / short as f32;
    let width = ((w as f32 * scale).round() as u32).max(side);
    let height = ((h as f32 * scale).round() as u32).max(side);

    // Lanczos3 (PLAN.md §8): más caro que el triangular, pero en una
    // reducción de 12 Mpx la diferencia de nitidez se ve.
    let scaled = image.resize_exact(width, height, FilterType::Lanczos3);

    // Recorte centrado. Descentrarlo hacia arriba favorecería los
    // retratos y perjudicaría los paisajes; el centro no favorece a nadie
    // y es lo que hace `object-fit: cover`.
    let x = (width - side) / 2;
    let y = (height - side) / 2;
    scaled.crop_imm(x, y, side, side)
}

/// El JPEG de vista previa que la cámara dejó en el IFD1 del EXIF.
///
/// Es el **nivel 3** de la cascada de `PLAN.md` §8: casi toda cámara de
/// los 2000 escribe ahí una miniatura de 160×120 que se extrae sin
/// decodificar la imagen principal — 3 ms contra 40-150.
///
/// # Por qué NO va antes del nivel 4, que es lo que decía el plan
///
/// El plan lo quería como vista previa instantánea que el nivel 4
/// reemplaza después, y esa idea se cae por dos sitios distintos.
///
/// **El tamaño.** La escala mínima del chasis es 1,75, así que la celda
/// más pequeña pide 224 px y las grandes pasan de 800. Un 160×120 habría
/// que ampliarlo casi al doble: eso no es una vista previa, es una
/// miniatura mala que además se cachearía.
///
/// **La calidad, incluso cuando el tamaño da.** Una cámara moderna puede
/// dejar ahí un 320×240, que para una celda de 224 px "cabe". Pero ya es
/// un JPEG, así que servirlo sería recomprimir lo comprimido y encima
/// partiendo de una imagen que perdió casi todo su detalle. Este proyecto
/// subió la calidad JPEG de 82 a 90 porque el 82 se llevaba por delante
/// los bordes finos; cambiar eso por una doble compresión sería deshacer
/// esa decisión sin decirlo.
///
/// # Dónde sí gana, y es donde está
///
/// Cuando decodificar el archivo entero **falla**. Hasta ahora eso dejaba
/// una celda rota, y una tarjeta vieja con sectores malos conserva la
/// cabecera mucho más a menudo que la imagen. 160×120 ampliados se ven
/// mal; se ven, que es toda la diferencia. No compite con nada porque
/// ahí no había nada.
///
/// Devuelve `None` sin ruido ante cualquier cosa rara: sin EXIF, sin
/// IFD1, con desplazamientos fuera del buffer o con algo que no empieza
/// por `FFD8`. Es una red, no puede romper nada.
pub fn embedded_preview(bytes: &[u8]) -> Option<Vec<u8>> {
    let exif = exif::Reader::new()
        .read_from_container(&mut Cursor::new(bytes))
        .ok()?;
    preview_from_exif(&exif)
}

/// La parte que se puede probar sin fabricar un JPEG entero.
fn preview_from_exif(exif: &exif::Exif) -> Option<Vec<u8>> {
    let offset = exif
        .get_field(exif::Tag::JPEGInterchangeFormat, exif::In::THUMBNAIL)?
        .value
        .get_uint(0)? as usize;

    let length = exif
        .get_field(exif::Tag::JPEGInterchangeFormatLength, exif::In::THUMBNAIL)?
        .value
        .get_uint(0)? as usize;

    let buf = exif.buf();

    /* `checked_add` y no `+`: los dos números vienen del archivo, o sea
     * de fuera. Un EXIF malformado con un desplazamiento enorme desbordaría
     * la suma y el recorte de abajo pasaría por bueno un rango absurdo. */
    let end = offset.checked_add(length)?;
    if length == 0 || end > buf.len() {
        return None;
    }

    let slice = &buf[offset..end];

    /* Que empiece por SOI. La etiqueta dice dónde, no qué: algunas
     * cámaras dejan ahí una miniatura TIFF sin comprimir, y otras dejan
     * los punteros apuntando a basura. Sin esta comprobación se le daría
     * al decodificador algo que no es un JPEG. */
    if !slice.starts_with(&[0xFF, 0xD8]) {
        return None;
    }

    Some(slice.to_vec())
}

/// La etiqueta `Orientation` del EXIF, 1–8.
///
/// Sin esto la mitad de las fotos verticales salen tumbadas: la cámara no
/// gira los píxeles, escribe una etiqueta. Un archivo sin EXIF, o con un
/// EXIF corrupto, devuelve 1 — que es "tal cual" — en vez de fallar.
fn read_orientation(bytes: &[u8]) -> u32 {
    let mut cursor = Cursor::new(bytes);
    exif::Reader::new()
        .read_from_container(&mut cursor)
        .ok()
        .and_then(|exif| {
            exif.get_field(exif::Tag::Orientation, exif::In::PRIMARY)
                .and_then(|f| f.value.get_uint(0))
        })
        .unwrap_or(1)
}

/// Las ocho orientaciones. Las cuatro con espejo son raras pero existen
/// —salen de algunas cámaras frontales y de escáneres— y cuestan una
/// línea cada una.
fn apply_orientation(image: DynamicImage, orientation: u32) -> DynamicImage {
    match orientation {
        2 => image.fliph(),
        3 => image.rotate180(),
        4 => image.flipv(),
        5 => image.rotate90().fliph(),
        6 => image.rotate90(),
        7 => image.rotate270().fliph(),
        8 => image.rotate270(),
        // 1, y cualquier valor fuera de rango: tal cual.
        _ => image,
    }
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

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgb, RgbImage};

    /// Una carpeta de usar y tirar, como en `cache::store`.
    struct TempRoot(PathBuf);

    impl TempRoot {
        fn new(tag: &str) -> Self {
            use std::sync::atomic::{AtomicUsize, Ordering};
            static N: AtomicUsize = AtomicUsize::new(0);
            let dir = std::env::temp_dir().join(format!(
                "cyberview-thm-{tag}-{}-{}",
                std::process::id(),
                N.fetch_add(1, Ordering::Relaxed)
            ));
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
    }

    impl Drop for TempRoot {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// El caso de la cámara: `MOV001.AVI` con su `MOV001.THM` al lado.
    #[test]
    fn el_hermano_se_encuentra_por_el_nombre() {
        let root = TempRoot::new("hermano");
        let video = root.0.join("MOV001.AVI");
        let thm = root.0.join("MOV001.THM");
        std::fs::write(&video, b"no es un video de verdad").unwrap();
        std::fs::write(&thm, b"tampoco es un jpeg").unwrap();

        assert_eq!(sidecar_for(&video), Some(thm));
    }

    /// Un MP4 de hoy no lleva `.THM`, y eso no es un error: es que no hay
    /// nivel 2 para él y la cascada tiene que poder seguir.
    #[test]
    fn sin_hermano_no_se_inventa_ninguno() {
        let root = TempRoot::new("sin-hermano");
        let video = root.0.join("MAH0100.MP4");
        std::fs::write(&video, b"no es un video de verdad").unwrap();

        assert_eq!(sidecar_for(&video), None);
    }

    /// Y el `.THM` no es hermano de sí mismo: sin esta comprobación,
    /// pedir la miniatura de un `.thm` se serviría a sí mismo en bucle.
    #[test]
    fn un_thm_no_es_hermano_de_si_mismo() {
        let root = TempRoot::new("propio");
        let thm = root.0.join("MOV001.THM");
        std::fs::write(&thm, b"tampoco es un jpeg").unwrap();

        assert_eq!(sidecar_for(&thm), None);
    }

    /// El hermano SÍ se decodifica aunque su extensión no esté en ninguna
    /// lista de formatos — que es justo lo que `generate` rechaza. Las dos
    /// cosas a la vez, porque son las dos mitades de la misma decisión.
    #[test]
    fn el_hermano_se_decodifica_aunque_generate_lo_rechace() {
        let root = TempRoot::new("decodifica");
        let thm = root.0.join("MOV001.THM");
        let mut bytes = Vec::new();
        photo(160, 120)
            .write_to(&mut Cursor::new(&mut bytes), image::ImageFormat::Jpeg)
            .unwrap();
        std::fs::write(&thm, &bytes).unwrap();

        assert!(
            generate(&thm, 128, Shape::Square).is_err(),
            "por extensión, no se decodifica"
        );
        assert!(generate_from_sidecar(&thm, 128, Shape::Square).is_ok(), "por bytes, sí");
    }

    fn photo(w: u32, h: u32) -> DynamicImage {
        let mut img = RgbImage::new(w, h);
        // Un degradado, no un color plano: un JPEG de color plano
        // comprime a casi nada y no probaría gran cosa.
        for (x, y, px) in img.enumerate_pixels_mut() {
            *px = Rgb([(x % 256) as u8, (y % 256) as u8, 128]);
        }
        DynamicImage::ImageRgb8(img)
    }

    fn jpeg_bytes(image: &DynamicImage) -> Vec<u8> {
        let mut out = Cursor::new(Vec::new());
        let encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 90);
        image.write_with_encoder(encoder).unwrap();
        out.into_inner()
    }

    /// Lo que arregla la borrosidad: sale exactamente el cuadrado que la
    /// celda va a pintar, sin que el navegador tenga que estirar nada.
    /* ── El atajo: decodificar a escala reducida ───────────────────── */

    /// Un JPEG de verdad del tamaño pedido, codificado en memoria.
    fn jpeg_of(width: u32, height: u32) -> Vec<u8> {
        let mut img = RgbImage::new(width, height);
        // Un degradado, no un color plano: un plano comprime a nada y no
        // ejercita el decodificador.
        for (x, y, px) in img.enumerate_pixels_mut() {
            *px = Rgb([(x % 256) as u8, (y % 256) as u8, 128]);
        }
        encode_jpeg(&DynamicImage::ImageRgb8(img), Path::new("t.jpg")).unwrap()
    }

    /// Lo esencial: el atajo produce un cuadrado del tamaño pedido, igual
    /// que el camino general.
    #[test]
    fn the_scaled_path_gives_the_same_size_as_the_general_one() {
        let bytes = jpeg_of(2048, 1536);

        let fast = scaled_jpeg(&bytes, 256, Shape::Square).expect("atajo");
        let fitted = fit(&fast, 256, Shape::Square);

        assert_eq!(fitted.width(), 256);
        assert_eq!(fitted.height(), 256);
    }

    /// Y decodifica MENOS píxeles que el original, que es para lo que
    /// está. Sin esto, el atajo podría dejar de escalar y nadie se
    /// enteraría: seguiría dando miniaturas correctas, solo que lentas.
    #[test]
    fn the_scaled_path_really_decodes_fewer_pixels() {
        let bytes = jpeg_of(2048, 1536);

        let fast = scaled_jpeg(&bytes, 256, Shape::Square).expect("atajo");

        assert!(fast.width() < 2048, "decodificó a tamaño nativo: {}", fast.width());
        assert!(fast.width() >= 256 && fast.height() >= 256, "se quedó corto");
    }

    /// La trampa del `||` de `choose_idct_size`: con una panorámica, la
    /// escala que cumpliría a lo ancho deja el alto por debajo. Pidiendo
    /// en proporción, el lado corto llega igualmente.
    #[test]
    fn a_panorama_still_comes_back_big_enough_to_crop() {
        // 4096x512: a 1/8 serían 512x64, que habría que ampliar 4 veces.
        let bytes = jpeg_of(4096, 512);

        let fast = scaled_jpeg(&bytes, 256, Shape::Square).expect("panoramica");

        assert!(fast.height() >= 256, "el lado corto se quedó en {}", fast.height());
        assert!(fast.width() < 4096, "no escaló nada");
    }

    /// Pero la misma panorámica ENTERA sí vale: ahí manda el lado largo.
    #[test]
    fn the_same_panorama_is_fine_when_it_is_not_cropped() {
        let bytes = jpeg_of(4096, 512);

        let whole = scaled_jpeg(&bytes, 256, Shape::Whole).expect("entera");
        assert!(whole.width() >= 256);
    }

    /// Una foto más pequeña que el objetivo no se amplía ni se rechaza:
    /// se sirve como está, que es la regla de siempre.
    #[test]
    fn a_photo_smaller_than_the_target_is_still_taken() {
        let bytes = jpeg_of(120, 90);

        let fast = scaled_jpeg(&bytes, 256, Shape::Square).expect("pequeña");
        assert_eq!((fast.width(), fast.height()), (120, 90));
    }

    /// Lo que no es un JPEG no entra por aquí.
    #[test]
    fn something_that_is_not_a_jpeg_is_refused_by_the_shortcut() {
        assert!(scaled_jpeg(b"no soy un JPEG", 256, Shape::Square).is_none());
    }

    /// Y el camino general sigue funcionando para lo que el atajo rechaza:
    /// un PNG no es JPEG y tiene que salir igual de bien.
    #[test]
    fn a_png_still_goes_through_the_general_path() {
        let fx = TempRoot::new("png");
        let path = fx.0.join("captura.png");

        let img = DynamicImage::ImageRgb8(RgbImage::from_pixel(600, 400, Rgb([10, 20, 30])));
        img.save(&path).unwrap();

        let thumb = generate(&path, 128, Shape::Square).expect("png");
        let decoded = image::load_from_memory(&thumb).unwrap();
        assert_eq!((decoded.width(), decoded.height()), (128, 128));
    }

    /* ── El nivel 3: la vista previa del IFD1 ──────────────────────── */

    /// Un TIFF con IFD0 vacío e IFD1 apuntando a `preview`.
    ///
    /// Se fabrica a mano, como el de `metadata/exif.rs`, porque lo que hay
    /// que probar es el recorte del buffer por desplazamiento y longitud:
    /// fabricar un JPEG de verdad con EXIF sería probar al crate `image`.
    fn exif_with_preview(preview: &[u8]) -> exif::Exif {
        // Cabecera little-endian, IFD0 en el byte 8.
        let mut buf: Vec<u8> = vec![0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00];

        let ifd1_at: u32 = 8 + 2 + 4; // IFD0 sin entradas + su puntero
        buf.extend_from_slice(&0u16.to_le_bytes()); // IFD0: cero entradas
        buf.extend_from_slice(&ifd1_at.to_le_bytes()); // y a continuacion, IFD1

        // IFD1: dos entradas, y detras los bytes de la miniatura.
        let data_at = ifd1_at + 2 + 12 * 2 + 4;

        buf.extend_from_slice(&2u16.to_le_bytes());

        buf.extend_from_slice(&0x0201u16.to_le_bytes()); // JPEGInterchangeFormat
        buf.extend_from_slice(&4u16.to_le_bytes()); // LONG
        buf.extend_from_slice(&1u32.to_le_bytes());
        buf.extend_from_slice(&data_at.to_le_bytes());

        buf.extend_from_slice(&0x0202u16.to_le_bytes()); // ...Length
        buf.extend_from_slice(&4u16.to_le_bytes());
        buf.extend_from_slice(&1u32.to_le_bytes());
        buf.extend_from_slice(&(preview.len() as u32).to_le_bytes());

        buf.extend_from_slice(&0u32.to_le_bytes()); // no hay IFD2
        buf.extend_from_slice(preview);

        exif::Reader::new().read_raw(buf).expect("TIFF de prueba")
    }

    /// Un JPEG de verdad, pequeño, para meterlo dentro del EXIF.
    fn tiny_jpeg(side: u32) -> Vec<u8> {
        let image = DynamicImage::ImageRgb8(RgbImage::from_pixel(side, side, Rgb([9, 80, 200])));
        encode_jpeg(&image, Path::new("tiny.jpg")).unwrap()
    }

    /// Un archivo que se abre como JPEG, trae su EXIF con vista previa, y
    /// tiene la imagen principal destrozada.
    ///
    /// Es la tarjeta vieja con sectores malos de `PLAN.md` §12: la
    /// cabecera sobrevive mucho más a menudo que los datos.
    fn truncated_jpeg_with_preview(preview: &[u8]) -> Vec<u8> {
        let mut tiff: Vec<u8> = vec![0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00];
        let ifd1_at: u32 = 8 + 2 + 4;
        tiff.extend_from_slice(&0u16.to_le_bytes());
        tiff.extend_from_slice(&ifd1_at.to_le_bytes());

        let data_at = ifd1_at + 2 + 12 * 2 + 4;
        tiff.extend_from_slice(&2u16.to_le_bytes());
        tiff.extend_from_slice(&0x0201u16.to_le_bytes());
        tiff.extend_from_slice(&4u16.to_le_bytes());
        tiff.extend_from_slice(&1u32.to_le_bytes());
        tiff.extend_from_slice(&data_at.to_le_bytes());
        tiff.extend_from_slice(&0x0202u16.to_le_bytes());
        tiff.extend_from_slice(&4u16.to_le_bytes());
        tiff.extend_from_slice(&1u32.to_le_bytes());
        tiff.extend_from_slice(&(preview.len() as u32).to_le_bytes());
        tiff.extend_from_slice(&0u32.to_le_bytes());
        tiff.extend_from_slice(preview);

        let mut file: Vec<u8> = vec![0xFF, 0xD8];
        let payload_len = (2 + 6 + tiff.len()) as u16;
        file.extend_from_slice(&[0xFF, 0xE1]);
        file.extend_from_slice(&payload_len.to_be_bytes());
        file.extend_from_slice(b"Exif\0\0");
        file.extend_from_slice(&tiff);
        // Y aqui se acaba el archivo: no hay imagen que decodificar.
        file.extend_from_slice(&[0xFF, 0xDB, 0x00, 0x01]);
        file
    }

    /// Lo que este nivel existe para arreglar: antes, celda rota.
    #[test]
    fn a_broken_photo_falls_back_to_its_embedded_preview() {
        let fx = TempRoot::new("fallback");
        let path = fx.0.join("DSC01234.JPG");
        std::fs::write(&path, truncated_jpeg_with_preview(&tiny_jpeg(48))).unwrap();

        // Sin el nivel 3 esto es un Err: la imagen principal no existe.
        let thumb = generate(&path, 64, Shape::Square).expect("no hubo recurso");

        /* Sale a 48, que es el tamaño de la vista previa, y no a los 64
         * pedidos: el redimensionador no amplía nunca. Es la regla que ya
         * había y aquí acierta de pleno — inventar píxeles para llegar al
         * tamaño pedido sería enseñar una foto que la cámara no tomó. La
         * celda la estira con CSS, que es honesto y no se cachea. */
        let decoded = image::load_from_memory(&thumb).unwrap();
        assert_eq!(decoded.width(), 48);
        assert_eq!(decoded.height(), 48);
    }

    /// Y si el archivo roto tampoco trae vista previa, se sigue fallando
    /// como siempre: el nivel 3 es una red, no un tapador de errores.
    #[test]
    fn a_broken_photo_with_no_preview_still_fails() {
        let fx = TempRoot::new("nofallback");
        let path = fx.0.join("DSC09999.JPG");
        std::fs::write(&path, [0xFF, 0xD8, 0xFF, 0xDB, 0x00, 0x01]).unwrap();

        assert!(generate(&path, 64, Shape::Square).is_err());
    }

    #[test]
    fn the_embedded_preview_comes_back_whole() {
        let preview = [0xFF, 0xD8, 0x11, 0x22, 0x33, 0xFF, 0xD9];

        assert_eq!(
            preview_from_exif(&exif_with_preview(&preview)).as_deref(),
            Some(&preview[..])
        );
    }

    /// Sin IFD1 no hay nivel 3, y eso no es un fallo: se sigue a la
    /// decodificacion completa.
    #[test]
    fn no_thumbnail_ifd_is_none_not_an_error() {
        let exif = exif::Reader::new()
            .read_raw(vec![0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])
            .expect("TIFF vacio");

        assert_eq!(preview_from_exif(&exif), None);
    }

    /// Lo que no empieza por SOI no es un JPEG. Algunas camaras dejan ahi
    /// una miniatura TIFF sin comprimir, y darsela al decodificador seria
    /// pedirle que adivine.
    #[test]
    fn something_that_is_not_a_jpeg_is_refused() {
        let not_jpeg = [0x49, 0x49, 0x2A, 0x00, 0x11];

        assert_eq!(preview_from_exif(&exif_with_preview(&not_jpeg)), None);
    }

    #[test]
    fn a_zero_length_preview_is_refused() {
        assert_eq!(preview_from_exif(&exif_with_preview(&[])), None);
    }

    /// Un archivo cualquiera sin EXIF no entra en panico ni cuesta nada.
    #[test]
    fn bytes_without_exif_have_no_preview() {
        assert_eq!(embedded_preview(b"no soy un JPEG"), None);
    }

    #[test]
    #[test]
    fn produces_an_exact_square_whatever_the_aspect() {
        for (w, h) in [(1200, 600), (600, 1200), (1000, 1000), (4000, 2250)] {
            let out = resize_to_square(&photo(w, h), 256);
            assert_eq!((out.width(), out.height()), (256, 256), "{w}x{h}");
        }
    }

    /// El caso que motivó el cambio. Al lado largo, una 4:3 pedida a 512
    /// daba un lado corto de 384 y la celda lo estiraba un 33 %.
    #[test]
    fn a_four_by_three_photo_fills_the_square_without_stretching() {
        let out = resize_to_square(&photo(4000, 3000), 512);
        assert_eq!(out.height(), 512, "el lado corto llega al objetivo");
        assert_eq!(out.width(), 512);
    }

    /// Ampliar un `.THM` de 160×120 se vería peor y pesaría más.
    #[test]
    fn never_enlarges() {
        let out = resize_to_square(&photo(160, 120), 512);
        assert_eq!((out.width(), out.height()), (120, 120), "el cuadrado que da de sí");
    }

    /// Una tira muy alargada no puede degenerar en un lado de 0px.
    #[test]
    fn an_extreme_ratio_never_collapses_to_zero() {
        let out = resize_to_square(&photo(4000, 3), 128);
        assert_eq!((out.width(), out.height()), (3, 3));
    }

    /// El recorte es centrado, así que no favorece ni a retratos ni a
    /// paisajes. Se comprueba mirando qué franja del degradado sobrevive.
    #[test]
    fn the_crop_is_centred() {
        let out = resize_to_square(&photo(300, 100), 100);
        assert_eq!((out.width(), out.height()), (100, 100));

        // Con recorte centrado el píxel (0,0) viene de x≈100 del
        // original, no de x=0.
        let original = photo(300, 100);
        assert_ne!(
            out.to_rgb8().get_pixel(0, 0),
            original.to_rgb8().get_pixel(0, 0),
            "el recorte empieza en el borde: no está centrado"
        );
    }

    /// Sin esto, la mitad de las fotos verticales salen tumbadas.
    #[test]
    fn orientation_6_rotates_a_quarter_turn() {
        let out = apply_orientation(photo(100, 50), 6);
        assert_eq!((out.width(), out.height()), (50, 100));
    }

    #[test]
    fn orientation_1_and_garbage_leave_it_alone() {
        for value in [1, 0, 9, 99] {
            let out = apply_orientation(photo(100, 50), value);
            assert_eq!((out.width(), out.height()), (100, 50), "orientación {value}");
        }
    }

    #[test]
    fn the_eight_orientations_swap_axes_only_when_they_should() {
        let swaps = [5, 6, 7, 8];
        for value in 1..=8 {
            let out = apply_orientation(photo(100, 50), value);
            let swapped = (out.width(), out.height()) == (50, 100);
            assert_eq!(swapped, swaps.contains(&value), "orientación {value}");
        }
    }

    /// Un archivo sin EXIF no falla: devuelve "tal cual".
    #[test]
    fn missing_or_broken_exif_reads_as_one() {
        assert_eq!(read_orientation(&jpeg_bytes(&photo(10, 10))), 1);
        assert_eq!(read_orientation(b"esto no es una imagen"), 1);
        assert_eq!(read_orientation(&[]), 1);
    }

    /// Un tamaño cualquiera del rango vale, que es lo que permite pedir
    /// exactamente lo que se va a dibujar y no reescalar nada.
    #[test]
    fn any_size_inside_the_range_is_valid() {
        for size in [MIN_THUMB, 128, 448, 672, 896, MAX_THUMB] {
            assert!(is_valid_size(size), "{size}");
        }
    }

    /// Y el rango sigue acotando: el tamaño llega por URL.
    #[test]
    fn sizes_outside_the_range_are_rejected() {
        for size in [0, 1, 63, MAX_THUMB + 1, 99999, u32::MAX] {
            assert!(!is_valid_size(size), "{size}");
        }
    }

    /// El techo cubre la celda grande en una pantalla al 200 %.
    #[test]
    fn the_ceiling_covers_a_scaled_large_cell_on_a_dense_screen() {
        let needed = (256.0_f32 * 1.75 * 2.0).ceil() as u32; // 896
        assert!(is_valid_size(needed), "{needed}px queda fuera del rango");
    }

    /// El PNG con alfa llega como RGBA y el codificador JPEG lo rechaza.
    /// Sin la conversión, cada PNG transparente daría miniatura de error.
    #[test]
    fn an_image_with_alpha_still_encodes() {
        let rgba = DynamicImage::ImageRgba8(image::RgbaImage::new(64, 64));
        let out = encode_jpeg(&rgba, Path::new("x.png")).unwrap();

        assert!(!out.is_empty());
        assert_eq!(&out[..2], &[0xFF, 0xD8], "cabecera JPEG");
    }

    #[test]
    fn what_comes_out_is_a_decodable_jpeg() {
        let out = encode_jpeg(&photo(300, 200), Path::new("x.jpg")).unwrap();
        let round_trip = image::load_from_memory(&out).unwrap();

        assert_eq!((round_trip.width(), round_trip.height()), (300, 200));
    }

    #[test]
    fn an_undecodable_format_is_rejected_before_reading() {
        let err = generate(Path::new(r"E:\DCIM\IMG_0001.HEIC"), 256, Shape::Square).unwrap_err();
        assert_eq!(err.code(), "unsupported-format");
    }

    #[test]
    fn a_missing_file_reports_instead_of_panicking() {
        let err = generate(Path::new(r"E:\DCIM\no-existe.JPG"), 256, Shape::Square).unwrap_err();
        assert_eq!(err.code(), "not-found");
    }
}
