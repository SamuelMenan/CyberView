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
    let resized = resize_to_square(&oriented, target);

    encode_jpeg(&resized, path)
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

    /// Lo que arregla la borrosidad: sale exactamente el cuadrado que la
    /// celda va a pintar, sin que el navegador tenga que estirar nada.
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
        let err = generate(Path::new(r"E:\DCIM\IMG_0001.HEIC"), 256).unwrap_err();
        assert_eq!(err.code(), "unsupported-format");
    }

    #[test]
    fn a_missing_file_reports_instead_of_panicking() {
        let err = generate(Path::new(r"E:\DCIM\no-existe.JPG"), 256).unwrap_err();
        assert_eq!(err.code(), "not-found");
    }
}
