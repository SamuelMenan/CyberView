use std::io::Cursor;

use image::{Rgb, RgbImage};

use super::embedded::preview_from_exif;
use super::fit::resize_to_square;
use super::*;
use crate::test_support::{jpeg_of, TempRoot};

fn from_file(path: &Path, target: u32, shape: Shape) -> CvResult<Vec<u8>> {
    generate(&std::fs::read(path).unwrap(), path, target, shape)
}

/// El caso de la cámara: `MOV001.AVI` con su `MOV001.THM` al lado.
#[test]
fn el_hermano_se_encuentra_por_el_nombre() {
    let root = TempRoot::new("hermano");
    let video = root.path().join("MOV001.AVI");
    let thm = root.path().join("MOV001.THM");
    std::fs::write(&video, b"no es un video de verdad").unwrap();
    std::fs::write(&thm, b"tampoco es un jpeg").unwrap();

    assert_eq!(sidecar_for(&video), Some(thm));
}

/// Un MP4 de hoy no lleva `.THM`, y eso no es un error: es que no hay
/// nivel 2 para él y la cascada tiene que poder seguir.
#[test]
fn sin_hermano_no_se_inventa_ninguno() {
    let root = TempRoot::new("sin-hermano");
    let video = root.path().join("MAH0100.MP4");
    std::fs::write(&video, b"no es un video de verdad").unwrap();

    assert_eq!(sidecar_for(&video), None);
}

/// Y el `.THM` no es hermano de sí mismo: sin esta comprobación,
/// pedir la miniatura de un `.thm` se serviría a sí mismo en bucle.
#[test]
fn un_thm_no_es_hermano_de_si_mismo() {
    let root = TempRoot::new("propio");
    let thm = root.path().join("MOV001.THM");
    std::fs::write(&thm, b"tampoco es un jpeg").unwrap();

    assert_eq!(sidecar_for(&thm), None);
}

/// El hermano SÍ se decodifica aunque su extensión no esté en ninguna
/// lista de formatos — que es justo lo que `generate` rechaza. Las dos
/// cosas a la vez, porque son las dos mitades de la misma decisión.
#[test]
fn el_hermano_se_decodifica_aunque_generate_lo_rechace() {
    let root = TempRoot::new("decodifica");
    let thm = root.path().join("MOV001.THM");
    let mut bytes = Vec::new();
    photo(160, 120)
        .write_to(&mut Cursor::new(&mut bytes), image::ImageFormat::Jpeg)
        .unwrap();
    std::fs::write(&thm, &bytes).unwrap();

    assert!(
        from_file(&thm, 128, Shape::Square).is_err(),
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

/* ── El atajo: decodificar a escala reducida ───────────────────── */

fn reduced(bytes: &[u8], target: u32, shape: Shape) -> Option<DynamicImage> {
    crate::media::wic::decode(bytes, Detail::AtLeast { target, shorter_side: !shape.is_whole() })
}

/// Lo esencial: el atajo produce un cuadrado del tamaño pedido, igual
/// que el camino general.
#[test]
fn the_scaled_path_gives_the_same_size_as_the_general_one() {
    let bytes = jpeg_of(2048, 1536);

    let fast = reduced(&bytes, 256, Shape::Square).expect("atajo");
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

    let fast = reduced(&bytes, 256, Shape::Square).expect("atajo");

    assert!(fast.width() < 2048, "decodificó a tamaño nativo: {}", fast.width());
    assert!(fast.width() >= 256 && fast.height() >= 256, "se quedó corto");
}

/// La trampa: con una panorámica, la
/// escala que cumpliría a lo ancho deja el alto por debajo. Pidiendo
/// en proporción, el lado corto llega igualmente.
#[test]
fn a_panorama_still_comes_back_big_enough_to_crop() {
    // 4096x512: a 1/8 serían 512x64, que habría que ampliar 4 veces.
    let bytes = jpeg_of(4096, 512);

    let fast = reduced(&bytes, 256, Shape::Square).expect("panoramica");

    assert!(fast.height() >= 256, "el lado corto se quedó en {}", fast.height());
    assert!(fast.width() < 4096, "no escaló nada");
}

/// Pero la misma panorámica ENTERA sí vale: ahí manda el lado largo.
#[test]
fn the_same_panorama_is_fine_when_it_is_not_cropped() {
    let bytes = jpeg_of(4096, 512);

    let whole = reduced(&bytes, 256, Shape::Whole).expect("entera");
    assert!(whole.width() >= 256);
}

/// Una foto más pequeña que el objetivo no se amplía ni se rechaza:
/// se sirve como está, que es la regla de siempre.
#[test]
fn a_photo_smaller_than_the_target_is_still_taken() {
    let bytes = jpeg_of(120, 90);

    let fast = reduced(&bytes, 256, Shape::Square).expect("pequeña");
    assert_eq!((fast.width(), fast.height()), (120, 90));
}

/// Lo que no es un JPEG no entra por aquí.
#[test]
fn something_that_is_not_a_jpeg_is_refused_by_the_shortcut() {
    assert!(reduced(b"no soy un JPEG", 256, Shape::Square).is_none());
}

/// Y el camino general sigue funcionando para lo que el atajo rechaza:
/// un PNG no es JPEG y tiene que salir igual de bien.
#[test]
fn a_png_still_goes_through_the_general_path() {
    let fx = TempRoot::new("png");
    let path = fx.path().join("captura.png");

    let img = DynamicImage::ImageRgb8(RgbImage::from_pixel(600, 400, Rgb([10, 20, 30])));
    img.save(&path).unwrap();

    let thumb = from_file(&path, 128, Shape::Square).expect("png");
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
    encode_jpeg(&image, Path::new("tiny.jpg"), 90).unwrap()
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
    let path = fx.path().join("DSC01234.JPG");
    std::fs::write(&path, truncated_jpeg_with_preview(&tiny_jpeg(48))).unwrap();

    // Sin el nivel 3 esto es un Err: la imagen principal no existe.
    let thumb = from_file(&path, 64, Shape::Square).expect("no hubo recurso");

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
    let path = fx.path().join("DSC09999.JPG");
    std::fs::write(&path, [0xFF, 0xD8, 0xFF, 0xDB, 0x00, 0x01]).unwrap();

    assert!(from_file(&path, 64, Shape::Square).is_err());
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
    let out = encode_jpeg(&rgba, Path::new("x.png"), 90).unwrap();

    assert!(!out.is_empty());
    assert_eq!(&out[..2], &[0xFF, 0xD8], "cabecera JPEG");
}

#[test]
fn what_comes_out_is_a_decodable_jpeg() {
    let out = encode_jpeg(&photo(300, 200), Path::new("x.jpg"), 90).unwrap();
    let round_trip = image::load_from_memory(&out).unwrap();

    assert_eq!((round_trip.width(), round_trip.height()), (300, 200));
}

#[test]
fn what_is_not_a_photo_is_rejected_before_reading() {
    let err = generate(b"", Path::new(r"E:\DCIM\MAH00001.MP4"), 256, Shape::Square).unwrap_err();
    assert_eq!(err.code(), "unsupported-format");
}

fn turned(jpeg: &[u8], orientation: u8) -> Vec<u8> {
    let mut tiff = b"Exif\0\0II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0".to_vec();
    tiff.extend([orientation, 0, 0, 0, 0, 0, 0, 0]);
    let mut out = [&jpeg[..2], &[0xFF, 0xE1], &(tiff.len() as u16 + 2).to_be_bytes()].concat();
    out.extend(tiff);
    out.extend(&jpeg[2..]);
    out
}

fn passing(photo: &[u8], target: u32) -> Option<(u32, u32)> {
    let (offset, length) = copy_inside(photo, Path::new("a.jpg"))?;
    let copy = &photo[offset as usize..][..length as usize];
    let shown = from_copy(photo, copy, Path::new("a.jpg"), target, Shape::Whole)?;
    let image = image::load_from_memory(&shown).unwrap();
    Some((image.width(), image.height()))
}

#[test]
fn the_copy_inside_stands_like_the_photo() {
    let copy = jpeg_of(640, 480);
    let photo = with_copy(&jpeg_of(1600, 1200), &copy, 0x4001_0002);
    assert_eq!(passing(&photo, 320), Some((320, 240)));
    assert_eq!(passing(&photo, 2048), Some((640, 480)), "no se amplía");
    /* El EXIF va antes del índice, como en una cámara. */
    let upright = turned(&photo, 6);
    assert_eq!(passing(&upright, 320), Some((240, 320)));
    assert_eq!(passing(&upright, 2048), Some((480, 640)));
}

#[test]
fn a_copy_with_another_framing_is_not_shown() {
    let photo = with_copy(&jpeg_of(1600, 900), &jpeg_of(640, 480), 0x4001_0002);
    assert_eq!(passing(&photo, 320), None);
}
