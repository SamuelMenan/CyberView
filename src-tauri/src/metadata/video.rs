//! Lo que Windows sabe de un vídeo: duración, tamaño, cadencia y códec.
//!
//! Son las propiedades que enseña el Explorador. Se leen de la cabecera, sin
//! decodificar nada, y valen para cualquier formato que el sistema conozca.

use std::path::Path;

#[derive(Debug, Clone, Default, PartialEq)]
pub struct VideoInfo {
    pub duration: Option<f64>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    /// Fotogramas por segundo.
    pub frame_rate: Option<f64>,
    /// Bits por segundo.
    pub bitrate: Option<u32>,
    pub codec: Option<String>,
}

#[cfg(not(windows))]
pub fn read(_path: &Path) -> VideoInfo {
    VideoInfo::default()
}

#[cfg(windows)]
pub fn read(path: &Path) -> VideoInfo {
    use windows::core::{GUID, HSTRING};
    use windows::Win32::Foundation::PROPERTYKEY;
    use windows::Win32::System::Variant::{VT_UI4, VT_UI8};
    use windows::Win32::UI::Shell::PropertiesSystem::{
        IPropertyStore, SHGetPropertyStoreFromParsingName, GPS_DEFAULT,
    };

    use crate::media::com::ComGuard;

    const MEDIA: GUID = GUID::from_u128(0x64440490_4C8B_11D1_8B70_080036B11A03);
    const VIDEO: GUID = GUID::from_u128(0x64440491_4C8B_11D1_8B70_080036B11A03);
    const TICKS_PER_SECOND: f64 = 10_000_000.0;

    let _com = ComGuard::enter();
    // SAFETY: la cadena vive hasta el final de la llamada.
    let Ok(store) = (unsafe {
        SHGetPropertyStoreFromParsingName::<_, _, IPropertyStore>(&HSTRING::from(path.as_os_str()), None, GPS_DEFAULT)
    }) else {
        return VideoInfo::default();
    };

    let number = |set: GUID, pid: u32| -> Option<u64> {
        // SAFETY: unión etiquetada; solo se lee el brazo que `vt` declara.
        unsafe {
            let value = store.GetValue(&PROPERTYKEY { fmtid: set, pid }).ok()?;
            let inner = &value.Anonymous.Anonymous;
            match inner.vt {
                VT_UI8 => Some(inner.Anonymous.uhVal),
                VT_UI4 => Some(u64::from(inner.Anonymous.ulVal)),
                _ => None,
            }
        }
        .filter(|value| *value > 0)
    };
    let small = |pid: u32| number(VIDEO, pid).and_then(|value| u32::try_from(value).ok());

    VideoInfo {
        duration: number(MEDIA, 3).map(|ticks| ticks as f64 / TICKS_PER_SECOND),
        width: small(3),
        height: small(4),
        frame_rate: small(6).map(|rate| f64::from(rate) / 1000.0),
        bitrate: small(43).or_else(|| small(8)),
        codec: small(44).and_then(codec_name),
    }
}

/// El nombre que la gente reconoce, y si no las cuatro letras.
#[cfg_attr(not(windows), allow(dead_code))]
fn codec_name(four: u32) -> Option<String> {
    let letters: String = four.to_le_bytes().iter().map(|&b| char::from(b)).collect();
    let letters = letters.trim_matches(|c: char| !c.is_ascii_graphic()).to_uppercase();
    let name = match letters.as_str() {
        "H264" | "AVC1" | "X264" => "H.264",
        "HEVC" | "HVC1" | "H265" => "H.265",
        "MP4V" | "M4S2" | "XVID" | "DIVX" | "DX50" | "FMP4" => "MPEG-4",
        "MJPG" => "Motion JPEG",
        "MPG1" | "MPEG" => "MPEG-1",
        "MPG2" => "MPEG-2",
        other if other.chars().all(|c| c.is_ascii_alphanumeric()) && !other.is_empty() => other,
        _ => return None,
    };
    Some(name.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codecs_have_names_people_know() {
        let name = |four: &[u8; 4]| codec_name(u32::from_le_bytes(*four));
        assert_eq!(name(b"H264").as_deref(), Some("H.264"));
        assert_eq!(name(b"mp4v").as_deref(), Some("MPEG-4"));
        assert_eq!(name(b"MJPG").as_deref(), Some("Motion JPEG"));
        assert_eq!(name(b"ab12").as_deref(), Some("AB12"));
        assert_eq!(codec_name(0), None);
    }

    #[test]
    fn a_missing_file_is_empty_not_a_panic() {
        assert_eq!(read(Path::new(r"C:\no\existe.mp4")), VideoInfo::default());
    }
}
