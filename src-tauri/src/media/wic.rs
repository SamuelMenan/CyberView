//! El motor de imagen de Windows (WIC).
//!
//! Decodifica un JPEG varias veces más rápido que un decodificador en Rust y
//! abre lo que el crate `image` no sabe: HEIC, TIFF y los RAW para los que
//! Windows tenga códec. No añade nada al instalador porque ya está en el sistema.
//!
//! Solo lee, y siempre de memoria: aquí no llega ni una ruta.

use image::DynamicImage;

/// Hasta dónde hace falta reconstruir la imagen.
#[derive(Debug, Clone, Copy)]
pub enum Detail {
    /// Todos los píxeles.
    Full,
    /// Lo mínimo para que el lado que decide llegue a `target`.
    AtLeast { target: u32, shorter_side: bool },
}

/// Los píxeles en sRGB, **sin girar**: la orientación es cosa de quien llama.
///
/// `None` ante cualquier duda, porque siempre hay otro camino.
#[cfg(windows)]
pub fn decode(bytes: &[u8], detail: Detail) -> Option<DynamicImage> {
    windows_impl::decode(bytes, detail).ok().flatten()
}

#[cfg(not(windows))]
pub fn decode(_bytes: &[u8], _detail: Detail) -> Option<DynamicImage> {
    None
}

/// Cuánto mide, sin decodificarla. Basta con el principio del archivo.
#[cfg(windows)]
pub fn dimensions(bytes: &[u8]) -> Option<(u32, u32)> {
    windows_impl::dimensions(bytes).ok()
}

#[cfg(not(windows))]
pub fn dimensions(_bytes: &[u8]) -> Option<(u32, u32)> {
    None
}

#[cfg(windows)]
#[allow(non_upper_case_globals)] // los nombres son los de Windows
mod windows_impl {
    use super::{Detail, DynamicImage};

    use windows::core::{Interface, Result, GUID};
    use windows::Win32::Graphics::Imaging::*;
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};

    use crate::media::com::ComGuard;

    /// La fábrica se queda en el hilo. Crearla para cada foto cargaba y
    /// descargaba el motor entero cada vez.
    struct Engine {
        factory: IWICImagingFactory,
        /* El último: COM se cierra cuando ya no queda nada suyo en uso. */
        _com: ComGuard,
    }

    thread_local! {
        static ENGINE: Option<Engine> = {
            let com = ComGuard::enter();
            // SAFETY: COM está en marcha en este hilo y `Engine` lo mantiene así.
            unsafe { CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER) }
                .ok()
                .map(|factory| Engine { factory, _com: com })
        };
    }

    /// La primera imagen del archivo. `bytes` tiene que vivir más que ella.
    unsafe fn open(factory: &IWICImagingFactory, bytes: &[u8]) -> Result<(IWICBitmapFrameDecode, u32, u32)> {
        let stream = factory.CreateStream()?;
        stream.InitializeFromMemory(bytes)?;
        let decoder =
            factory.CreateDecoderFromStream(&stream, std::ptr::null(), WICDecodeMetadataCacheOnDemand)?;
        let frame = decoder.GetFrame(0)?;
        let (mut width, mut height) = (0, 0);
        frame.GetSize(&mut width, &mut height)?;
        Ok((frame, width, height))
    }

    pub fn dimensions(bytes: &[u8]) -> Result<(u32, u32)> {
        ENGINE
            .try_with(|engine| match engine {
                // SAFETY: nada de lo creado sale de aquí.
                Some(engine) => unsafe { open(&engine.factory, bytes) }.map(|(_, w, h)| (w, h)),
                None => Err(windows::core::Error::empty()),
            })
            .unwrap_or_else(|_| Err(windows::core::Error::empty()))
    }

    pub fn decode(bytes: &[u8], detail: Detail) -> Result<Option<DynamicImage>> {
        ENGINE
            .try_with(|engine| match engine {
                Some(engine) => pixels(&engine.factory, bytes, detail),
                None => Ok(None),
            })
            .unwrap_or(Ok(None))
    }

    fn pixels(
        factory: &IWICImagingFactory,
        bytes: &[u8],
        detail: Detail,
    ) -> Result<Option<DynamicImage>> {
        // SAFETY: `bytes` vive más que todo lo que se crea aquí, y ningún
        // objeto sale de la función.
        unsafe {
            let (frame, width, height) = open(factory, bytes)?;
            let format = frame.GetPixelFormat()?;
            /* CMYK sin su perfil sale con los colores cambiados, y una foto de
             * color equivocado es peor que una lenta. */
            if width == 0 || height == 0 || is_cmyk(&format) {
                return Ok(None);
            }

            let source = match shrink(factory, &frame, (width, height), detail)? {
                Some(small) => small,
                None => frame.cast()?,
            };
            let source = match foreign_profile(factory, &frame)? {
                Some(profile) => to_srgb(factory, &source, &profile).unwrap_or(source),
                None => source,
            };
            read(factory, &source)
        }
    }

    fn is_cmyk(format: &GUID) -> bool {
        [
            GUID_WICPixelFormat32bppCMYK,
            GUID_WICPixelFormat64bppCMYK,
            GUID_WICPixelFormat40bppCMYKAlpha,
            GUID_WICPixelFormat80bppCMYKAlpha,
        ]
        .contains(format)
    }

    /// La versión reducida que el propio códec sabe dar: en un JPEG, a 1/2,
    /// 1/4 o 1/8 sin reconstruir el resto.
    ///
    /// Se queda con la más pequeña que **llegue** a lo pedido. Nunca una corta:
    /// habría que ampliarla, y quedaría borrosa y guardada borrosa.
    unsafe fn shrink(
        factory: &IWICImagingFactory,
        frame: &IWICBitmapFrameDecode,
        (width, height): (u32, u32),
        detail: Detail,
    ) -> Result<Option<IWICBitmapSource>> {
        let Detail::AtLeast { target, shorter_side } = detail else {
            return Ok(None);
        };
        let Ok(transform) = frame.cast::<IWICBitmapSourceTransform>() else {
            return Ok(None);
        };
        let deciding = |w: u32, h: u32| if shorter_side { w.min(h) } else { w.max(h) };

        for step in [8, 4, 2] {
            let (mut w, mut h) = (width.div_ceil(step), height.div_ceil(step));
            if deciding(w, h) < target || transform.GetClosestSize(&mut w, &mut h).is_err() {
                continue;
            }
            if w >= width || deciding(w, h) < target {
                continue;
            }
            let mut format = GUID_WICPixelFormat24bppBGR;
            transform.GetClosestPixelFormat(&mut format)?;
            if format != GUID_WICPixelFormat24bppBGR {
                return Ok(None);
            }
            let stride = (w * 3).next_multiple_of(4);
            let mut buffer = vec![0u8; stride as usize * h as usize];
            transform.CopyPixels(
                std::ptr::null(),
                w,
                h,
                &format,
                WICBitmapTransformRotate0,
                stride,
                &mut buffer,
            )?;
            let small = factory.CreateBitmapFromMemory(w, h, &format, stride, &buffer)?;
            return Ok(Some(small.cast()?));
        }
        Ok(None)
    }

    /// El perfil de color de la foto, si no es el de siempre.
    ///
    /// Una cámara en Adobe RGB guarda los mismos números con otro significado:
    /// leídos como sRGB salen apagados. El visor los interpreta bien porque
    /// enseña el original; las miniaturas perdían el perfil por el camino.
    unsafe fn foreign_profile(
        factory: &IWICImagingFactory,
        frame: &IWICBitmapFrameDecode,
    ) -> Result<Option<IWICColorContext>> {
        let mut count = 0;
        if frame.GetColorContexts(&mut [], &mut count).is_err() || count == 0 {
            return Ok(None);
        }
        let mut contexts = Vec::with_capacity(count as usize);
        for _ in 0..count {
            contexts.push(Some(factory.CreateColorContext()?));
        }
        frame.GetColorContexts(&mut contexts, &mut count)?;
        Ok(contexts.into_iter().flatten().find(|context| is_foreign(context)))
    }

    unsafe fn is_foreign(context: &IWICColorContext) -> bool {
        const ADOBE_RGB: u32 = 2;
        match context.GetType() {
            Ok(WICColorContextExifColorSpace) => {
                context.GetExifColorSpace().is_ok_and(|space| space == ADOBE_RGB)
            }
            Ok(WICColorContextProfile) => {
                let mut size = 0;
                let _ = context.GetProfileBytes(&mut [], &mut size);
                let mut profile = vec![0u8; size as usize];
                if size == 0 || context.GetProfileBytes(&mut profile, &mut size).is_err() {
                    return false;
                }
                !names_srgb(&profile)
            }
            _ => false,
        }
    }

    /// El nombre va en texto dentro del perfil, en ASCII o en UTF-16.
    fn names_srgb(profile: &[u8]) -> bool {
        let has = |needle: &[u8]| profile.windows(needle.len()).any(|part| part == needle);
        has(b"sRGB") || has(b"s\0R\0G\0B")
    }

    unsafe fn to_srgb(
        factory: &IWICImagingFactory,
        source: &IWICBitmapSource,
        profile: &IWICColorContext,
    ) -> Result<IWICBitmapSource> {
        const SRGB: u32 = 1;
        let target = factory.CreateColorContext()?;
        target.InitializeFromExifColorSpace(SRGB)?;
        let transform = factory.CreateColorTransformer()?;
        transform.Initialize(source, profile, &target, &GUID_WICPixelFormat24bppBGR)?;
        transform.cast()
    }

    unsafe fn read(
        factory: &IWICImagingFactory,
        source: &IWICBitmapSource,
    ) -> Result<Option<DynamicImage>> {
        let (mut width, mut height) = (0, 0);
        source.GetSize(&mut width, &mut height)?;
        let converter = factory.CreateFormatConverter()?;
        converter.Initialize(
            source,
            &GUID_WICPixelFormat24bppRGB,
            WICBitmapDitherTypeNone,
            None,
            0.0,
            WICBitmapPaletteTypeCustom,
        )?;
        let stride = width * 3;
        let mut buffer = vec![0u8; stride as usize * height as usize];
        converter.CopyPixels(std::ptr::null(), stride, &mut buffer)?;
        Ok(image::RgbImage::from_raw(width, height, buffer).map(DynamicImage::ImageRgb8))
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    use crate::test_support::jpeg_of;

    #[test]
    fn a_whole_photo_keeps_its_size_and_its_colours() {
        let image = decode(&jpeg_of(640, 480), Detail::Full).unwrap().to_rgb8();
        assert_eq!(image.dimensions(), (640, 480));
        let [r, g, b] = image.get_pixel(200, 40).0;
        assert!(r.abs_diff(200) < 12 && g.abs_diff(40) < 12 && b.abs_diff(128) < 12, "{r} {g} {b}");
    }

    #[test]
    fn garbage_is_none_not_a_panic() {
        assert!(decode(b"no soy una foto", Detail::Full).is_none());
        assert!(decode(&[], Detail::Full).is_none());
        assert_eq!(dimensions(b"nada"), None);
    }

    #[test]
    fn it_opens_what_the_image_crate_does_not() {
        /* Un TIFF de 2×1 sin comprimir: rojo y azul. */
        let tag = |id: u16, kind: u16, count: u32, value: u32| {
            [&id.to_le_bytes()[..], &kind.to_le_bytes(), &count.to_le_bytes(), &value.to_le_bytes()].concat()
        };
        let mut tiff = [b"II*\0".as_slice(), &8u32.to_le_bytes(), &9u16.to_le_bytes()].concat();
        for entry in [
            tag(256, 3, 1, 2), tag(257, 3, 1, 1), tag(258, 3, 1, 8), tag(259, 3, 1, 1), tag(262, 3, 1, 2),
            tag(273, 4, 1, 122), tag(277, 3, 1, 3), tag(278, 3, 1, 1), tag(279, 4, 1, 6),
        ] {
            tiff.extend(entry);
        }
        tiff.extend([0; 4]);
        assert_eq!(tiff.len(), 122);
        tiff.extend([255, 0, 0, 0, 0, 255]);

        assert_eq!(dimensions(&tiff), Some((2, 1)));
        let image = decode(&tiff, Detail::Full).unwrap().to_rgb8();
        assert_eq!((image.get_pixel(0, 0).0, image.get_pixel(1, 0).0), ([255, 0, 0], [0, 0, 255]));
    }
}
