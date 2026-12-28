//! Lo que el EXIF sabe de la imagen: su vista previa y cómo está girada.

use std::io::Cursor;

use image::DynamicImage;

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
pub(super) fn embedded_preview(bytes: &[u8]) -> Option<Vec<u8>> {
    let exif = exif::Reader::new()
        .read_from_container(&mut Cursor::new(bytes))
        .ok()?;
    preview_from_exif(&exif)
}

/// La parte que se puede probar sin fabricar un JPEG entero.
pub(super) fn preview_from_exif(exif: &exif::Exif) -> Option<Vec<u8>> {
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
pub(crate) fn read_orientation(bytes: &[u8]) -> u32 {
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

/// Si los colores son los de siempre. En Adobe RGB la copia de dentro no lo
/// dice, y saldría apagada un instante antes que la buena.
pub(super) fn has_plain_colours(head: &[u8]) -> bool {
    const SRGB: u32 = 1;
    exif::Reader::new()
        .read_from_container(&mut Cursor::new(head))
        .ok()
        .and_then(|exif| exif.get_field(exif::Tag::ColorSpace, exif::In::PRIMARY)?.value.get_uint(0))
        .is_none_or(|space| space == SRGB)
}

/// Las ocho orientaciones. Las cuatro con espejo son raras pero existen
/// —salen de algunas cámaras frontales y de escáneres— y cuestan una
/// línea cada una.
pub(crate) fn apply_orientation(image: DynamicImage, orientation: u32) -> DynamicImage {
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
