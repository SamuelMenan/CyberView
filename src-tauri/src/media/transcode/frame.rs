//! Un fotograma suelto de un vídeo, a su tamaño real.

use std::path::Path;

use image::RgbImage;
use windows::core::GUID;
use windows::Win32::Media::MediaFoundation::*;
use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
use windows::Win32::System::Variant::VT_I8;

use super::reader::{find_streams, open_reader, select};
use super::session::MediaFoundation;
use super::types::{failed_at, get_pair, media_type, set_pair, set_size, size_of, Guid};
use super::video::display_size;
use crate::error::CvResult;
use crate::media::com::ComGuard;

const TICKS_PER_SECOND: f64 = 10_000_000.0;

/// Al saltar se cae en el fotograma clave anterior; de ahí se avanza hasta el
/// pedido. El tope es para un archivo que no dé marcas de tiempo sensatas.
const MAX_STEPS: u32 = 1200;

/// El que se está viendo en el segundo `at`.
pub fn grab(source: &Path, at: f64) -> CvResult<RgbImage> {
    let _com = ComGuard::enter();
    let _mf = MediaFoundation::start(source)?;
    let fail = |detail: &str| failed_at("fotograma", source, detail);

    let reader = open_reader(source)?;
    let stream = find_streams(&reader).0.ok_or_else(|| fail("sin pista de imagen"))?;
    select(&reader, stream, None, source)?;

    let native = unsafe { reader.GetNativeMediaType(stream, 0) }.map_err(|e| failed_at("fotograma", source, e))?;
    let (width, height) = display_size(&native).ok_or_else(|| fail("sin tamaño"))?;
    let rgb = || media_type(&[(&MF_MT_MAJOR_TYPE, Guid(MFMediaType_Video)), (&MF_MT_SUBTYPE, Guid(MFVideoFormat_RGB32))], source);
    let sized = rgb()?;
    set_size(&sized, width, height, source)?;
    set_pair(&sized, &MF_MT_PIXEL_ASPECT_RATIO, 1, 1, source)?;
    if unsafe { reader.SetCurrentMediaType(stream, None, &sized) }.is_err() {
        unsafe { reader.SetCurrentMediaType(stream, None, &rgb()?) }.map_err(|e| failed_at("fotograma", source, e))?;
    }

    let wanted = (at.max(0.0) * TICKS_PER_SECOND) as i64;
    if wanted > 0 {
        /* Si el archivo no se deja saltar, se avanza desde el principio. */
        let _ = unsafe { reader.SetCurrentPosition(&GUID::zeroed(), &position(wanted)) };
    }

    let mut last = None;
    for _ in 0..MAX_STEPS {
        let (mut flags, mut timestamp, mut sample) = (0u32, 0i64, None);
        unsafe { reader.ReadSample(stream, 0, None, Some(&mut flags), Some(&mut timestamp), Some(&mut sample)) }
            .map_err(|e| failed_at("fotograma", source, e))?;
        if let Some(sample) = sample {
            /* El que toca es el último que empezó antes de ese instante. */
            if timestamp > wanted && last.is_some() {
                break;
            }
            last = Some(sample);
            if timestamp >= wanted {
                break;
            }
        }
        if flags & MF_SOURCE_READERF_ENDOFSTREAM.0 as u32 != 0 {
            break;
        }
    }
    let sample = last.ok_or_else(|| fail("no hay fotograma ahí"))?;
    let current = unsafe { reader.GetCurrentMediaType(stream) }.map_err(|e| failed_at("fotograma", source, e))?;
    pixels(&sample, &current, source)
}

fn position(ticks: i64) -> PROPVARIANT {
    let mut value = PROPVARIANT::default();
    // SAFETY: se escribe el brazo que declara `vt`; un entero no reserva nada.
    unsafe {
        let inner = &mut *value.Anonymous.Anonymous;
        inner.vt = VT_I8;
        inner.Anonymous.hVal = ticks;
    }
    value
}

fn pixels(sample: &IMFSample, media: &IMFMediaType, source: &Path) -> CvResult<RgbImage> {
    let fail = |e: windows::core::Error| failed_at("fotograma", source, e);
    let (width, height) = size_of(media).ok_or_else(|| failed_at("fotograma", source, "sin tamaño"))?;
    let (row, lines) = (width as usize * 4, height as usize);
    /* Negativo: las filas vienen de abajo arriba. */
    let stride = unsafe { media.GetUINT32(&MF_MT_DEFAULT_STRIDE) }.map_or(row as i32, |value| value as i32);
    let step = stride.unsigned_abs() as usize;

    let buffer = unsafe { sample.ConvertToContiguousBuffer() }.map_err(fail)?;
    let (mut data, mut length) = (std::ptr::null_mut(), 0u32);
    unsafe { buffer.Lock(&mut data, None, Some(&mut length)) }.map_err(fail)?;
    // SAFETY: `Lock` garantiza `length` bytes hasta `Unlock`, y se copian antes.
    let bytes = unsafe { std::slice::from_raw_parts(data, length as usize) }.to_vec();
    let _ = unsafe { buffer.Unlock() };
    if step < row || bytes.len() < step * lines {
        return Err(failed_at("fotograma", source, "búfer corto"));
    }

    Ok(RgbImage::from_fn(width, height, |x, y| {
        let line = if stride < 0 { lines - 1 - y as usize } else { y as usize };
        let at = line * step + x as usize * 4;
        image::Rgb([bytes[at + 2], bytes[at + 1], bytes[at]])
    }))
}

/// El tamaño de un píxel del vídeo, si no es cuadrado.
pub(super) fn pixel_shape(media: &IMFMediaType) -> (u32, u32) {
    get_pair(media, &MF_MT_PIXEL_ASPECT_RATIO).filter(|&(x, y)| x > 0 && y > 0).unwrap_or((1, 1))
}
