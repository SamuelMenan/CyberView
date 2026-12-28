//! Leer el EXIF de una foto. **Solo la cabecera.**
//!
//! `PLAN.md` §9. Nunca durante el escaneo: leer EXIF de 5.000 archivos lo
//! triplicaría. Se lee bajo demanda, cuando el usuario selecciona algo.
//!
//! # Nada de aquí propaga un fallo
//!
//! Un EXIF corrupto, ausente o con basura dentro devuelve `None` en el
//! campo que toque, nunca un error. Es deliberado: **una foto sin EXIF no
//! es un problema**, es una foto. El panel enseña lo que sepa y cambia de
//! título, y eso lo decide el frontend mirando qué campos vinieron.
//!
//! # Qué se formatea aquí y qué no
//!
//! Solo lo que necesita ver el dato crudo. `ExposureTime` es un racional
//! y "1/250" solo se puede construir teniendo numerador y denominador, así
//! que sale hecho de aquí. En cambio `FNumber` sale como número (3.5) y el
//! prefijo "F" lo pone la interfaz, porque eso es copy y vive en
//! `strings.ts`.

use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;

use crate::media::source::{self, Turn};
use crate::media::{formats, wic};
use crate::library::details::Details;
use crate::metadata::{local_time, model, video};

use exif::{DateTime, In, Tag, Value};
use serde::Serialize;

/// Lo que se muestra en la ficha. Todo opcional: `PLAN.md` §9 dice que
/// una fila sin dato **se oculta**, no enseña un guion. Un panel corto
/// parece correcto; un panel de guiones parece roto.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExifData {
    pub fields: Vec<ExifField>,
    pub make: Option<String>,
    pub model: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub iso: Option<u32>,
    /// Ya formateado como fracción: "1/250", o "2.5" si pasa del segundo.
    pub exposure_time: Option<String>,
    pub f_number: Option<f64>,
    /// En milímetros.
    pub focal_length: Option<f64>,
    /// Fecha local ingenua, `YYYY-MM-DDTHH:MM:SS`.
    ///
    /// **El EXIF no tiene zona horaria** y aquí no se inventa una. El
    /// frontend la formatea con `Intl.DateTimeFormat` tal cual.
    pub taken_at: Option<String>,
    /// `true` si `taken_at` salió del mtime y no del EXIF. La ficha lo
    /// marca con ° para no dar por buena una fecha que no es de captura.
    pub date_is_fallback: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct ExifField {
    pub tag: String,
    pub ifd: String,
    pub value: String,
}

impl ExifData {
    /// Si trae algo de la cámara. Lo usa el frontend para elegir entre
    /// `CAMERA INFORMATION` y `FILE INFORMATION`.
    pub fn has_camera_data(&self) -> bool {
        self.make.is_some() || self.model.is_some() || self.iso.is_some()
    }
}

/// Lee lo que haga falta de `path`.
///
/// Con `BufReader`: `kamadak-exif` para de leer al acabar la cabecera, así
/// que un JPEG de 12 MB no se carga entero para sacar cuatro campos.
pub fn read(path: &Path) -> ExifData {
    let mut data = if formats::kind_for_path(path) == formats::MediaKind::Video {
        from_video(video::read(path))
    } else {
        from_exif(path).unwrap_or_default()
    };

    // Las dimensiones también salen de la cabecera de la imagen, que es
    // barato, y muchas cámaras viejas no escriben PixelXDimension.
    if data.width.is_none() || data.height.is_none() {
        if let Some((w, h)) = dimensions(path) {
            data.width = Some(w);
            data.height = Some(h);
        }
    }

    // Sin fecha de captura se cae al mtime, marcado como tal.
    if data.taken_at.is_none() {
        if let Some(stamp) = mtime_as_naive(path) {
            data.taken_at = Some(stamp);
            data.date_is_fallback = true;
        }
    }

    data
}

/// Lo que mide una foto sin EXIF. Con el principio del archivo basta; un RAW o
/// un TIFF que guarde sus datos al final se queda sin medida, no sin foto.
fn dimensions(path: &Path) -> Option<(u32, u32)> {
    const HEAD: u64 = 1024 * 1024;
    if formats::kind_for_path(path) != formats::MediaKind::Image {
        return None;
    }
    let mut head = Vec::new();
    File::open(path).ok()?.take(HEAD).read_to_end(&mut head).ok()?;
    wic::dimensions(&head).or_else(|| {
        let reader = image::ImageReader::new(std::io::Cursor::new(&head)).with_guessed_format().ok()?;
        reader.into_dimensions().ok()
    })
}

/// Lo justo para ordenar y agrupar una biblioteca entera.
///
/// Un RAW se lee solo por el principio, que es donde están los datos: el
/// lector de EXIF cargaría los 25 MB en memoria.
pub fn brief(path: &Path) -> Details {
    /* En un JPEG los datos caben en los dos primeros segmentos. Leer cuatro veces
     * más, por miles de fotos, eran segundos de tarjeta. */
    const HEAD: u64 = 128 * 1024;
    const LONGER: u64 = 512 * 1024;
    let read = |length| source::read_part(path, 0, length, Turn::Details).map(|head| brief_of(&head));
    match read(HEAD) {
        Ok(found) if found.taken_at.is_some() && found.width.is_some() => found,
        Ok(_) => read(LONGER).unwrap_or_default(),
        Err(_) => Details::default(),
    }
}

fn brief_of(head: &[u8]) -> Details {
    let found = exif::Reader::new()
        .continue_on_error(true)
        .read_from_container(&mut std::io::Cursor::new(head))
        .or_else(|error| error.distill_partial_result(|_| {}))
        .ok();
    let uint = |tag| found.as_ref()?.get_field(tag, In::PRIMARY)?.value.get_uint(0);
    let text = |tag| found.as_ref().and_then(|exif| text_of(exif, tag));

    let mut size = uint(Tag::PixelXDimension).zip(uint(Tag::PixelYDimension));
    if size.is_none() {
        size = wic::dimensions(head);
    }
    Details {
        taken_at: found.as_ref().and_then(taken_at),
        width: size.map(|(width, _)| width),
        height: size.map(|(_, height)| height),
        camera: model::label(text(Tag::Make).as_deref(), text(Tag::Model).as_deref()),
        duration: None,
    }
}

fn text_of(exif: &exif::Exif, tag: Tag) -> Option<String> {
    let raw = exif.get_field(tag, In::PRIMARY)?.display_value().to_string();
    // Una cadena vacía es lo mismo que no tenerla, y hay cámaras que
    // escriben `Make` en blanco en vez de omitirlo.
    let cleaned = raw.trim().trim_matches('"').trim().to_string();
    (!cleaned.is_empty()).then_some(cleaned)
}

fn taken_at(exif: &exif::Exif) -> Option<String> {
    datetime(exif, Tag::DateTimeOriginal).or_else(|| datetime(exif, Tag::DateTimeDigitized))
}

/// Solo `Make` y `Model`, sin las lecturas de más que hace [`read`].
///
/// Para deducir el modelo de cámara de una tarjeta (`metadata::model`) se
/// miran 20 archivos, y a `read` le sobran dos cosas para eso: abre la
/// imagen otra vez para sacar las dimensiones y pregunta el `mtime`
/// cuando no hay fecha. Veinte veces cada una, por dos campos que no se
/// usan.
pub fn camera_tags(path: &Path) -> (Option<String>, Option<String>) {
    match from_exif(path) {
        Some(data) => (data.make, data.model),
        None => (None, None),
    }
}

/// Un vídeo no trae EXIF, pero lo que sabe Windows cabe en la misma ficha.
fn from_video(info: video::VideoInfo) -> ExifData {
    let field = |tag: &str, value: Option<String>| {
        value.map(|value| ExifField { tag: tag.into(), ifd: "video".into(), value })
    };
    ExifData {
        width: info.width,
        height: info.height,
        fields: [
            field("Duration", info.duration.map(|seconds| seconds.to_string())),
            field("FrameRate", info.frame_rate.map(|rate| rate.to_string())),
            field("Bitrate", info.bitrate.map(|bits| bits.to_string())),
            field("Codec", info.codec),
        ]
        .into_iter()
        .flatten()
        .collect(),
        ..ExifData::default()
    }
}

/// `None` si el archivo no se abre o no trae EXIF. No es un error.
fn from_exif(path: &Path) -> Option<ExifData> {
    let file = File::open(path).ok()?;
    let mut reader = BufReader::new(file);
    let exif = exif::Reader::new().read_from_container(&mut reader).ok()?;

    let text = |tag: Tag| text_of(&exif, tag);

    let uint = |tag: Tag| -> Option<u32> {
        exif.get_field(tag, In::PRIMARY)?.value.get_uint(0)
    };

    let rational = |tag: Tag| -> Option<(u32, u32)> {
        match &exif.get_field(tag, In::PRIMARY)?.value {
            Value::Rational(v) => v.first().map(|r| (r.num, r.denom)),
            _ => None,
        }
    };

    Some(ExifData {
        fields: exif.fields().map(|field| {
            let value = match &field.value {
                Value::Undefined(bytes, _) => format!("{} bytes", bytes.len()),
                _ => field.display_value().with_unit(&exif).to_string(),
            };
            // Bound unusually long comments; vendor blobs are represented by their size.
            let mut chars = value.chars();
            let mut value: String = chars.by_ref().take(2048).collect();
            if chars.next().is_some() { value.push('\u{2026}'); }
            ExifField { tag: field.tag.to_string(), ifd: field.ifd_num.to_string(), value }
        }).collect(),
        make: text(Tag::Make),
        model: text(Tag::Model),
        width: uint(Tag::PixelXDimension),
        height: uint(Tag::PixelYDimension),
        iso: uint(Tag::PhotographicSensitivity),
        exposure_time: rational(Tag::ExposureTime).map(|(n, d)| format_shutter(n, d)),
        f_number: rational(Tag::FNumber).and_then(|(n, d)| ratio(n, d)),
        focal_length: rational(Tag::FocalLength).and_then(|(n, d)| ratio(n, d)),
        taken_at: taken_at(&exif),
        date_is_fallback: false,
    })
}

fn ratio(num: u32, denom: u32) -> Option<f64> {
    (denom != 0).then(|| f64::from(num) / f64::from(denom))
}

/// "1/250" por debajo del segundo, "2.5" por encima.
///
/// Una cámara escribe 1/250 como el racional 1/250, pero también hay
/// quien escribe 4/1000. Se normaliza a numerador 1 para que la ficha
/// diga siempre lo mismo ante la misma exposición.
fn format_shutter(num: u32, denom: u32) -> String {
    let Some(seconds) = ratio(num, denom) else {
        return "0".to_string();
    };

    if seconds >= 1.0 {
        // Las exposiciones largas se leen mejor en segundos que como
        // "5/1", que parece una fracción sin serlo.
        let text = format!("{seconds:.1}");
        return text.trim_end_matches(".0").to_string();
    }

    if seconds <= 0.0 {
        return "0".to_string();
    }

    format!("1/{}", (1.0 / seconds).round() as u64)
}

/// La fecha de una etiqueta, en ISO.
///
/// Se parsea desde los **bytes crudos** con el parser del propio crate,
/// no desde `display_value()`. Esa distinción costó un bug: para una
/// etiqueta de fecha, `display_value()` no devuelve el `YYYY:MM:DD` del
/// EXIF sino un `YYYY-MM-DD` ya embellecido, así que cualquier lector que
/// espere los dos puntos del formato original la descarta entera y se
/// cae al mtime — en silencio, porque una fecha de reserva parece una
/// fecha normal.
fn datetime(exif: &exif::Exif, tag: Tag) -> Option<String> {
    let field = exif.get_field(tag, In::PRIMARY)?;
    let Value::Ascii(ref values) = field.value else {
        return None;
    };

    let dt = DateTime::from_ascii(values.first()?).ok()?;

    /* Fechas basura. `0000:00:00 00:00:00` es **frecuente** en cámaras
     * baratas y en tarjetas cuya pila se agotó; dejarla pasar pondría
     * todas esas fotos en el año cero. `from_ascii` ya rechaza el valor
     * en blanco, pero no un mes 13. */
    if dt.year == 0 || !(1..=12).contains(&dt.month) || !(1..=31).contains(&dt.day) {
        return None;
    }

    Some(format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}",
        dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second
    ))
}

/// El mtime como fecha local ingenua, misma forma que la del EXIF.
fn mtime_as_naive(path: &Path) -> Option<String> {
    local_time::naive(std::fs::metadata(path).ok()?.modified().ok()?)
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shutter_reads_as_a_fraction_under_a_second() {
        assert_eq!(format_shutter(1, 250), "1/250");
        assert_eq!(format_shutter(1, 60), "1/60");
    }

    /// Hay cámaras que escriben 4/1000 en vez de 1/250. La ficha tiene
    /// que decir lo mismo ante la misma exposición.
    #[test]
    fn equivalent_rationals_normalise_to_the_same_text() {
        assert_eq!(format_shutter(4, 1000), format_shutter(1, 250));
        assert_eq!(format_shutter(2, 120), "1/60");
    }

    /// "5/1" parece una fracción sin serlo.
    #[test]
    fn long_exposures_read_as_seconds() {
        assert_eq!(format_shutter(5, 1), "5");
        assert_eq!(format_shutter(5, 2), "2.5");
        assert_eq!(format_shutter(1, 1), "1");
    }

    #[test]
    fn a_zero_denominator_does_not_divide_by_zero() {
        assert_eq!(format_shutter(1, 0), "0");
        assert_eq!(format_shutter(0, 100), "0");
    }

    /// Construye un EXIF de una etiqueta con el valor ascii dado, para
    /// poder probar `datetime` sin un archivo de verdad.
    fn exif_with_date(raw: &[u8]) -> exif::Exif {
        // Un TIFF mínimo: cabecera little-endian, un IFD con
        // DateTimeOriginal (0x9003) dentro del IFD Exif (0x8769).
        let mut buf: Vec<u8> = vec![0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00];
        buf.extend_from_slice(&1u16.to_le_bytes()); // una entrada
        buf.extend_from_slice(&0x8769u16.to_le_bytes()); // ExifIFDPointer
        buf.extend_from_slice(&4u16.to_le_bytes()); // LONG
        buf.extend_from_slice(&1u32.to_le_bytes());
        buf.extend_from_slice(&26u32.to_le_bytes()); // offset del sub-IFD
        buf.extend_from_slice(&0u32.to_le_bytes()); // fin del IFD0

        let value_offset = 26 + 2 + 12 + 4;
        buf.extend_from_slice(&1u16.to_le_bytes());
        buf.extend_from_slice(&0x9003u16.to_le_bytes()); // DateTimeOriginal
        buf.extend_from_slice(&2u16.to_le_bytes()); // ASCII
        buf.extend_from_slice(&(raw.len() as u32).to_le_bytes());
        buf.extend_from_slice(&(value_offset as u32).to_le_bytes());
        buf.extend_from_slice(&0u32.to_le_bytes());
        buf.extend_from_slice(raw);

        exif::Reader::new().read_raw(buf).expect("TIFF de prueba")
    }

    /// El bug que mandaba toda fecha al mtime: `display_value()` de una
    /// etiqueta de fecha devuelve `YYYY-MM-DD`, no el `YYYY:MM:DD` del
    /// EXIF. Se lee de los bytes crudos justamente por esto.
    #[test]
    fn exif_dates_become_iso() {
        let exif = exif_with_date(b"2004:08:12 14:33:07\0");
        assert_eq!(
            datetime(&exif, Tag::DateTimeOriginal).as_deref(),
            Some("2004-08-12T14:33:07")
        );
    }

    /// La fecha basura más común: cámaras baratas y tarjetas con la pila
    /// agotada. Dejarla pasar pondría esas fotos en el año cero.
    #[test]
    fn garbage_dates_are_rejected() {
        for raw in [
            &b"0000:00:00 00:00:00\0"[..],
            &b"0000:01:01 00:00:00\0"[..],
            &b"2004:13:01 00:00:00\0"[..],
            &b"2004:00:12 00:00:00\0"[..],
            &b"2004:08:32 00:00:00\0"[..],
            &b"no es una fecha\0"[..],
            &b"\0"[..],
        ] {
            let exif = exif_with_date(raw);
            assert!(
                datetime(&exif, Tag::DateTimeOriginal).is_none(),
                "{}",
                String::from_utf8_lossy(raw)
            );
        }
    }



    #[test]
    fn ratio_guards_the_denominator() {
        assert_eq!(ratio(35, 10), Some(3.5));
        assert_eq!(ratio(1, 0), None);
    }

    /// La garantía del módulo: sin EXIF no hay error, hay campos vacíos.
    #[test]
    fn a_file_without_exif_yields_empty_fields_not_an_error() {
        let data = read(Path::new(r"E:\no-existe.JPG"));

        assert_eq!(data.make, None);
        assert_eq!(data.model, None);
        assert!(!data.has_camera_data());
    }

    #[test]
    fn camera_data_is_detected_from_any_of_its_fields() {
        let mut data = ExifData::default();
        assert!(!data.has_camera_data());

        data.model = Some("DSC-H70".into());
        assert!(data.has_camera_data());
    }
}
