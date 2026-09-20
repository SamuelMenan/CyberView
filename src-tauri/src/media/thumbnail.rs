//! Generar una miniatura a partir del archivo original.
//!
//! De la cascada de cuatro niveles de `PLAN.md` §8 aquí están el 1 y el
//! 4: caché en disco y decodificación completa. Los niveles 2 (`.THM`
//! hermano) y 3 (JPEG embebido en el IFD1 del EXIF) son optimizaciones
//! sobre este mismo camino y entran después — el nivel 3 es el que hace
//! que la galería se sienta instantánea, pero sin el 4 no hay nada que
//! reemplazar.
//!
//! De este módulo solo salen bytes JPEG. No decide dónde se guardan ni
//! quién los pide.

use std::io::Cursor;
use std::path::Path;

use image::imageops::FilterType;
use image::DynamicImage;

use crate::error::{CvError, CvResult};
use crate::media::formats;

/// Calidad JPEG de `PLAN.md` §8. Subirla infla la caché sin que se note
/// a 256px; bajarla saca artefactos en los cielos, que es donde más se
/// ven en fotos de cámara.
const JPEG_QUALITY: u8 = 82;

/// Los tamaños que se pueden pedir, **en píxeles reales**.
///
/// No son los tres pasos del toolbar. El toolbar habla en unidades de
/// diseño (128/192/256), y una unidad de diseño **no es un píxel**: con
/// `--cv-scale: 1.75` una celda de 256du se dibuja a 448px, y encima
/// Windows puede estar al 125 % o al 150 %. Pedir 256px para una caja de
/// 448 es ampliar un 175 %, que es exactamente como se ve.
///
/// Así que aquí van píxeles, en pasos, y el frontend elige el primero que
/// cubre lo que de verdad va a dibujar. La lista sigue siendo cerrada
/// porque el tamaño llega por URL y sin validar, un `…/99999/…` pediría
/// redimensionar a 99999px.
pub const THUMB_SIZES: &[u32] = &[128, 192, 256, 384, 512, 768];

pub fn is_valid_size(target: u32) -> bool {
    THUMB_SIZES.contains(&target)
}

/// Decodifica, rota y redimensiona. Devuelve JPEG.
pub fn generate(path: &Path, target: u32) -> CvResult<Vec<u8>> {
    if !formats::can_decode(path) {
        return Err(CvError::UnsupportedFormat { path: path.to_path_buf() });
    }

    let bytes = std::fs::read(path).map_err(|e| CvError::from_io(path, &e))?;

    /* Un archivo de 0 bytes o truncado no tumba nada: sale como
     * `unreadable` y la celda muestra miniatura de error (SPEC §8). El
     * `detail` guarda lo que dijo el decodificador, para el log. */
    let decoded = image::load_from_memory(&bytes).map_err(|e| CvError::Unreadable {
        path: path.to_path_buf(),
        detail: Some(e.to_string()),
    })?;

    let oriented = apply_orientation(decoded, read_orientation(&bytes));
    let resized = resize_to_long_edge(&oriented, target);

    encode_jpeg(&resized, path)
}

/// Redimensiona al **lado largo**, conservando proporción.
///
/// Nunca amplía: una foto de 160×120 pedida a 256 se queda como está. Un
/// `.THM` escalado a 256 se vería peor que el mismo archivo tal cual, y
/// además pesaría más.
fn resize_to_long_edge(image: &DynamicImage, target: u32) -> DynamicImage {
    let (w, h) = (image.width(), image.height());
    let long = w.max(h);

    if long <= target || long == 0 {
        return image.clone();
    }

    let scale = target as f32 / long as f32;
    let width = ((w as f32 * scale).round() as u32).max(1);
    let height = ((h as f32 * scale).round() as u32).max(1);

    // Lanczos3 (PLAN.md §8): más caro que el triangular, pero en una
    // reducción de 12 Mpx a 256px la diferencia de nitidez se ve.
    image.resize_exact(width, height, FilterType::Lanczos3)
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

    #[test]
    fn resizes_to_the_long_edge_keeping_aspect() {
        let wide = resize_to_long_edge(&photo(1200, 600), 256);
        assert_eq!((wide.width(), wide.height()), (256, 128));

        let tall = resize_to_long_edge(&photo(600, 1200), 256);
        assert_eq!((tall.width(), tall.height()), (128, 256));
    }

    /// Ampliar un `.THM` de 160×120 a 256 se vería peor y pesaría más.
    #[test]
    fn never_enlarges() {
        let small = photo(160, 120);
        let out = resize_to_long_edge(&small, 256);
        assert_eq!((out.width(), out.height()), (160, 120));
    }

    #[test]
    fn a_square_stays_square() {
        let out = resize_to_long_edge(&photo(1000, 1000), 192);
        assert_eq!((out.width(), out.height()), (192, 192));
    }

    /// Una tira muy alargada no puede degenerar en un lado de 0px.
    #[test]
    fn an_extreme_ratio_never_collapses_to_zero() {
        let out = resize_to_long_edge(&photo(4000, 3), 128);
        assert_eq!(out.width(), 128);
        assert!(out.height() >= 1);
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

    #[test]
    fn only_the_listed_sizes_are_valid() {
        for size in THUMB_SIZES {
            assert!(is_valid_size(*size));
        }
        for size in [0, 1, 127, 257, 449, 99999] {
            assert!(!is_valid_size(size), "{size}");
        }
    }

    /// La celda grande con `--cv-scale: 1.75` se dibuja a 448px, y en un
    /// monitor al 150 % son 672. Si la lista se quedara en 256, volvería
    /// la borrosidad que esto arregla.
    #[test]
    fn the_list_covers_a_scaled_large_cell_on_a_dense_screen() {
        let needed = (256.0_f32 * 1.75 * 1.5).ceil() as u32; // 672
        assert!(
            THUMB_SIZES.iter().any(|s| *s >= needed),
            "ningún paso cubre {needed}px"
        );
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
        let err = generate(Path::new(r"E:\DCIM\IMG_0001.HEIC"), 256).unwrap_err();
        assert_eq!(err.code(), "unsupported-format");
    }

    #[test]
    fn a_missing_file_reports_instead_of_panicking() {
        let err = generate(Path::new(r"E:\DCIM\no-existe.JPG"), 256).unwrap_err();
        assert_eq!(err.code(), "not-found");
    }
}
