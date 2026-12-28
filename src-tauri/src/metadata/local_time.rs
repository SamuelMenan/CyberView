//! De un instante del sistema a la hora que marcaba el reloj del usuario.
//!
//! El EXIF guarda hora local sin zona. Cuando no hay EXIF la fecha sale del
//! mtime, que es UTC, y tiene que acabar en la misma forma: si no, un vídeo
//! grabado de noche aparece al día siguiente y se importa a la carpeta del
//! mes que no es.

use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Civil {
    year: i64,
    month: u32,
    day: u32,
    hour: u32,
    minute: u32,
    second: u32,
}

/// `YYYY-MM-DDTHH:MM:SS`, en la hora local de esa fecha.
pub fn naive(time: SystemTime) -> Option<String> {
    let secs = time.duration_since(UNIX_EPOCH).ok()?.as_secs();
    let utc = civil(secs);
    let t = to_local(utc).unwrap_or(utc);

    Some(format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}",
        t.year, t.month, t.day, t.hour, t.minute, t.second
    ))
}

/// Con el horario **vigente en esa fecha**, no el de hoy: una foto de julio
/// vista en diciembre conserva su hora de verano.
#[cfg(windows)]
fn to_local(utc: Civil) -> Option<Civil> {
    use windows::Win32::Foundation::SYSTEMTIME;
    use windows::Win32::System::Time::SystemTimeToTzSpecificLocalTimeEx;

    let from = SYSTEMTIME {
        wYear: u16::try_from(utc.year).ok()?,
        wMonth: utc.month as u16,
        wDay: utc.day as u16,
        wHour: utc.hour as u16,
        wMinute: utc.minute as u16,
        wSecond: utc.second as u16,
        ..Default::default()
    };
    let mut to = SYSTEMTIME::default();

    // SAFETY: las dos estructuras son locales; `None` es la zona del equipo.
    unsafe { SystemTimeToTzSpecificLocalTimeEx(None, &from, &mut to) }.ok()?;

    Some(Civil {
        year: to.wYear.into(),
        month: to.wMonth.into(),
        day: to.wDay.into(),
        hour: to.wHour.into(),
        minute: to.wMinute.into(),
        second: to.wSecond.into(),
    })
}

#[cfg(not(windows))]
fn to_local(_utc: Civil) -> Option<Civil> {
    None
}

/// A mano y no con `chrono`: son unas líneas y `PLAN.md` §4 no lista una
/// dependencia de fechas.
fn civil(secs: u64) -> Civil {
    let (year, month, day) = civil_from_days((secs / 86_400) as i64);
    let rem = (secs % 86_400) as u32;
    Civil { year, month, day, hour: rem / 3600, minute: rem % 3600 / 60, second: rem % 60 }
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
    use std::time::Duration;

    #[test]
    fn known_dates_come_out_right() {
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        assert_eq!(civil_from_days(19_000), (2022, 1, 8));
        assert_eq!(civil_from_days(11_016), (2000, 2, 29));
    }

    /// A2 de la auditoría. No se puede fijar una hora esperada sin saber la
    /// zona del equipo, así que se comprueba lo que vale en todas: el
    /// desfase es el mismo a cualquier hora del mismo día y cabe en 14 h.
    #[test]
    #[cfg(windows)]
    fn the_time_is_the_local_one() {
        let utc = civil(1_092_321_187); // 2004-08-12 14:33:07 UTC
        let local = to_local(utc).unwrap();
        let minutes = |c: Civil| (c.day as i64 * 24 + c.hour as i64) * 60 + c.minute as i64;
        let offset = minutes(local) - minutes(utc);

        assert!(offset.abs() <= 14 * 60);
        assert_eq!(offset % 15, 0);
        assert_eq!(local.second, utc.second);

        let text = naive(UNIX_EPOCH + Duration::from_secs(1_092_321_187)).unwrap();
        assert_eq!(text, format!("2004-08-{:02}T{:02}:{:02}:07", local.day, local.hour, local.minute));
    }
}
