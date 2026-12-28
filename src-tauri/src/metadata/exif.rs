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
use std::io::BufReader;
use std::path::Path;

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
    let mut data = from_exif(path).unwrap_or_default();

    // Las dimensiones también salen de la cabecera de la imagen, que es
    // barato, y muchas cámaras viejas no escriben PixelXDimension.
    if data.width.is_none() || data.height.is_none() {
        if let Ok((w, h)) = image::image_dimensions(path) {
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

/// `None` si el archivo no se abre o no trae EXIF. No es un error.
fn from_exif(path: &Path) -> Option<ExifData> {
    let file = File::open(path).ok()?;
    let mut reader = BufReader::new(file);
    let exif = exif::Reader::new().read_from_container(&mut reader).ok()?;

    let text = |tag: Tag| -> Option<String> {
        let field = exif.get_field(tag, In::PRIMARY)?;
        let raw = field.display_value().to_string();
        let cleaned = raw.trim().trim_matches('"').trim().to_string();
        // Una cadena vacía es lo mismo que no tenerla, y hay cámaras que
        // escriben `Make` en blanco en vez de omitirlo.
        (!cleaned.is_empty()).then_some(cleaned)
    };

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
        taken_at: datetime(&exif, Tag::DateTimeOriginal)
            .or_else(|| datetime(&exif, Tag::DateTimeDigitized)),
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
///
/// Se calcula a mano desde el epoch en vez de traer `chrono`: son unas
/// líneas de aritmética civil y `PLAN.md` §4 no lista una dependencia de
/// fechas.
fn mtime_as_naive(path: &Path) -> Option<String> {
    let modified = std::fs::metadata(path).ok()?.modified().ok()?;
    let secs = modified.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs();

    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    let (h, m, s) = (rem / 3600, (rem % 3600) / 60, rem % 60);
    let (y, mo, d) = civil_from_days(days);

    Some(format!("{y:04}-{mo:02}-{d:02}T{h:02}:{m:02}:{s:02}"))
}

/// Días desde el epoch a fecha civil. Algoritmo de Howard Hinnant.
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;

    (if m <= 2 { y + 1 } else { y }, m, d)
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
        let exif = exif_with_date(b"2004:08:12 14:33:07 ");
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
            &b"0000:00:00 00:00:00 "[..],
            &b"0000:01:01 00:00:00 "[..],
            &b"2004:13:01 00:00:00 "[..],
            &b"2004:00:12 00:00:00 "[..],
            &b"2004:08:32 00:00:00 "[..],
            &b"no es una fecha "[..],
            &b" "[..],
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
    fn the_epoch_converts_correctly() {
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        assert_eq!(civil_from_days(19_000), (2022, 1, 8));
    }

    /// Un bisiesto de siglo, que es donde fallan las fórmulas ingenuas.
    #[test]
    fn leap_years_are_handled() {
        assert_eq!(civil_from_days(11_016), (2000, 2, 29));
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
