//! Decodificar un JPEG a escala reducida.

use std::io::Cursor;

use image::DynamicImage;

use super::Shape;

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
pub(super) fn scaled_jpeg(bytes: &[u8], target: u32, shape: Shape) -> Option<DynamicImage> {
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
