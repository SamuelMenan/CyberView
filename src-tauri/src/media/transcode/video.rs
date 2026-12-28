//! La pista de imagen: NV12 a la entrada, H.264 a la salida.

use std::path::Path;

use windows::Win32::Media::MediaFoundation::*;

use super::frame::pixel_shape;
use super::types::*;
use crate::error::CvResult;

/// El lado largo de la copia, como mucho.
///
/// Estas cámaras graban 720p o menos, así que en la práctica no recorta
/// nada; está para que un archivo grande de otra procedencia no ponga a
/// codificar 4K en el hilo de fondo. **Nunca amplía**: si el original es
/// más pequeño, se queda como está.
const MAX_LONG_SIDE: u32 = 1920;

/// Prepara la pista de imagen y devuelve `(índice en el lector,
/// índice en el escritor)`.
pub(super) fn setup_video(
    reader: &IMFSourceReader,
    writer: &IMFSinkWriter,
    stream: u32,
    seconds: Option<f64>,
    source: &Path,
) -> CvResult<(u32, u32)> {
    // SAFETY: el tipo nativo de la primera pista de vídeo.
    let native = unsafe { reader.GetNativeMediaType(stream, 0) }
        .map_err(|e| failed_at("tipo-video", source, e))?;

    let (width, height) = display_size(&native).ok_or_else(|| failed_at("tipo-video", source, "sin tamaño"))?;
    let (num, den) = frame_rate_of(&native);
    let (out_w, out_h) = fit(width, height);

    /* Lo que se le pide al lector: fotogramas ya decodificados y del
     * tamaño final. Si el redimensionado no se puede, se reintenta al
     * tamaño nativo antes de rendirse — más vale una copia grande que
     * ninguna. */
    let decoded = media_type(&[(&MF_MT_MAJOR_TYPE, Guid(MFMediaType_Video)), (&MF_MT_SUBTYPE, Guid(MFVideoFormat_NV12))], source)?;
    set_size(&decoded, out_w, out_h, source)?;
    /* Sin decir que los píxeles de salida son cuadrados, Windows rellena con
     * franjas negras en vez de estirar. */
    set_pair(&decoded, &MF_MT_PIXEL_ASPECT_RATIO, 1, 1, source)?;

    // SAFETY: tipo construido arriba; el lector lo copia.
    let sized = unsafe { reader.SetCurrentMediaType(stream, None, &decoded) }.is_ok();
    if !sized {
        let plain = media_type(&[(&MF_MT_MAJOR_TYPE, Guid(MFMediaType_Video)), (&MF_MT_SUBTYPE, Guid(MFVideoFormat_NV12))], source)?;
        // SAFETY: igual que arriba, sin tamaño.
        unsafe { reader.SetCurrentMediaType(stream, None, &plain) }
            .map_err(|e| failed_at("tipo-video", source, e))?;
    }

    // SAFETY: lo que el lector va a entregar de verdad, que es lo que
    // hay que declararle al escritor como entrada.
    let raw = unsafe { reader.GetCurrentMediaType(stream) }.map_err(|e| failed_at("tipo-video", source, e))?;
    let (in_w, in_h) = size_of(&raw).unwrap_or((out_w, out_h));
    let input = sanitize_video(&raw, in_w, in_h, num, den, source)?;

    // La salida: H.264 al mismo tamaño que entra.
    let out = media_type(&[(&MF_MT_MAJOR_TYPE, Guid(MFMediaType_Video)), (&MF_MT_SUBTYPE, Guid(MFVideoFormat_H264))], source)?;
    set_size(&out, in_w, in_h, source)?;
    // SAFETY: atributos del tipo de salida, todos por valor.
    unsafe {
        out.SetUINT32(&MF_MT_AVG_BITRATE, bitrate_for(in_w, in_h, f64::from(num) / f64::from(den), seconds))
            .map_err(|e| failed_at("tipo-video", source, e))?;
        /* Sin pedir el perfil alto: mete fotogramas B, y la copia sale
         * desplazada respecto al original. */
        out.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)
            .map_err(|e| failed_at("tipo-video", source, e))?;
    }
    set_pair(&out, &MF_MT_FRAME_RATE, num, den, source)?;
    set_pair(&out, &MF_MT_PIXEL_ASPECT_RATIO, 1, 1, source)?;

    // SAFETY: el escritor se queda con una referencia contada.
    let index = unsafe { writer.AddStream(&out) }.map_err(|e| failed_at("tipo-video", source, e))?;
    // SAFETY: y aquí se le dice qué le va a llegar.
    unsafe { writer.SetInputMediaType(index, &input, None) }.map_err(|e| failed_at("tipo-video", source, e))?;

    Ok((stream, index))
}

fn sanitize_video(
    raw: &IMFMediaType,
    width: u32,
    height: u32,
    num: u32,
    den: u32,
    path: &Path,
) -> CvResult<IMFMediaType> {
    let input = clone_type(raw, path)?;

    ensure_pair(&input, &MF_MT_FRAME_SIZE, width, height);
    ensure_pair(&input, &MF_MT_FRAME_RATE, num, den);
    ensure_pair(&input, &MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
    ensure_u32(&input, &MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32);
    /* Sin esto, algunos codificadores rechazan la entrada por no saber
     * si los fotogramas van sueltos o en secuencia. */
    ensure_u32(&input, &MF_MT_ALL_SAMPLES_INDEPENDENT, 1);
    /* NV12 guarda la luma seguida, así que el paso entre filas es el
     * ancho. Algunos codificadores lo exigen y no lo calculan. */
    ensure_u32(&input, &MF_MT_DEFAULT_STRIDE, width);

    Ok(input)
}

/// La cadencia declarada, o 30/1 si el archivo no la dice. No se deja
/// en cero: un MP4 sin cadencia en la salida no lo abre nadie.
fn frame_rate_of(media: &IMFMediaType) -> (u32, u32) {
    match get_pair(media, &MF_MT_FRAME_RATE) {
        Some((num, den)) if num > 0 && den > 0 => (num, den),
        _ => (30, 1),
    }
}

/// El tamaño de salida: nunca amplía, y siempre par.
///
/// Par porque NV12 guarda el color a la mitad de resolución en los dos
/// ejes: con un lado impar, el codificador o falla o redondea por su
/// cuenta y aparece una línea de basura en el borde.
fn fit(width: u32, height: u32) -> (u32, u32) {
    let long = width.max(height);
    if long <= MAX_LONG_SIDE {
        return (even(width), even(height));
    }

    let scale = MAX_LONG_SIDE as f64 / long as f64;
    (
        even((width as f64 * scale).round() as u32),
        even((height as f64 * scale).round() as u32),
    )
}

/// Lo que mide en pantalla.
///
/// Muchas videocámaras graban 1440×1080 con píxeles anchos para que se vea a
/// 1920. La copia sale con píxeles cuadrados: sin estirarla, todo el mundo
/// quedaba más delgado de lo que es.
pub(super) fn display_size(media: &IMFMediaType) -> Option<(u32, u32)> {
    let (width, height) = size_of(media)?;
    let (x, y) = pixel_shape(media);
    let scaled = |side: u32, by: u32, of: u32| {
        u32::try_from(u64::from(side) * u64::from(by) / u64::from(of)).unwrap_or(side)
    };
    Some(if x >= y { (even(scaled(width, x, y)), even(height)) } else { (even(width), even(scaled(height, y, x))) })
}

fn even(value: u32) -> u32 {
    value.max(2) & !1
}

/// Lo que puede pesar una copia, más o menos. La caché entera son 4 GB, y
/// una sola copia no debe echar a todas las demás.
const COPY_BYTES: f64 = 1.5e9;

/// El caudal de la copia, para que se note lo menos posible que lo es.
///
/// No se copia el del original: puede venir de un códec mucho menos
/// eficiente. Medido con un clip real de 720p (`transcode_real` lo dice):
/// 0,27 bits por píxel, lo que había, son 36,6 dB; 0,7 son 38,4 y tarda lo
/// mismo. Uno largo baja hasta donde haga falta para caber, sin pasar de
/// aquel mínimo.
fn bitrate_for(width: u32, height: u32, frames: f64, seconds: Option<f64>) -> u32 {
    let pixels = f64::from(width) * f64::from(height);
    let least = (pixels * 8.0).clamp(3e6, 20e6);
    let best = (pixels * frames.clamp(15.0, 60.0) * 0.7).clamp(6e6, 40e6);
    let fits = seconds.filter(|s| *s > 0.0).map_or(best, |s| COPY_BYTES * 8.0 / s);
    best.min(fits).max(least) as u32
}

#[cfg(test)]
mod tests {
    use super::bitrate_for;

    #[test]
    fn a_long_video_still_fits_in_the_cache_and_never_looks_worse_than_before() {
        let short = bitrate_for(1280, 720, 30.0, Some(30.0));
        let long = bitrate_for(1280, 720, 30.0, Some(20.0 * 60.0));
        let endless = bitrate_for(1280, 720, 30.0, Some(1e6));
        assert_eq!(short, bitrate_for(1280, 720, 30.0, None));
        assert!(short > 18_000_000 && long < short);
        assert!(f64::from(long) * 1200.0 / 8.0 < 1.6e9);
        assert_eq!(endless, 1280 * 720 * 8);
        assert_eq!(bitrate_for(320, 240, 15.0, None), 6_000_000);
    }
}
