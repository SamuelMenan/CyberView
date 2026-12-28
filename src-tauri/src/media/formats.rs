//! La lista de extensiones soportadas. **La única que existe.**
//!
//! Regla de AGENTS.md: una segunda lista en TypeScript es un bug. El
//! frontend la recibe por `get_supported_formats()` y no la copia. El
//! SPEC §8 lo pide con todas las letras: "Centralize media-type detection
//! so extensions are not duplicated throughout the codebase".
//!
//! Aquí no hay nada de Tauri a propósito: es lógica pura, se prueba con
//! `cargo test` sin levantar una ventana. La capa fina que la expone vive
//! en `commands/formats.rs`.

use std::path::Path;

use serde::Serialize;

/// Imágenes.
///
/// El SPEC §8 lista jpg, jpeg, png, webp, heic y tiff. Lo demás entra por
/// la línea Cyber-shot, que es la cámara que el proyecto dice servir:
///
/// - `tif` — la forma que escriben de verdad las cámaras y escáneres
///   viejos; el SPEC solo nombra la larga.
/// - `mpo` — par estéreo de los modelos con 3D Sweep Panorama (2010 en
///   adelante). Son dos JPEG concatenados y el primero decodifica bien,
///   así que es una foto de pleno derecho (`PLAN.md` §6). Si no estuviera
///   aquí, una tarjeta con panorámicas 3D perdería fotos sin avisar.
/// - `arw` — raw de Sony. Ninguna compacta de los 2000 lo escribe, pero
///   sí la R1 y las que comparten lector de tarjetas con una alfa.
/// - el resto de `RAW_EXTENSIONS` — el RAW de las demás marcas.
const IMAGE_EXTENSIONS: &[&str] =
    &["jpg", "jpeg", "png", "webp", "heic", "heif", "hif", "tiff", "tif", "mpo"];

/// Los negativos digitales. Todos llevan dentro la foto revelada por la
/// cámara, que es la que se enseña (`media::raw`).
const RAW_EXTENSIONS: &[&str] = &[
    "arw", "cr2", "cr3", "crw", "dng", "nef", "nrw", "orf", "pef", "raf", "rw2", "sr2", "srf", "srw",
];

/// Vídeo. Aquí no se decodifica nada todavía: la miniatura de vídeo es
/// trabajo posterior y ninguna de estas pasa por el crate `image`.
///
/// La lista cubre las tres generaciones de vídeo de Cyber-shot, porque
/// una tarjeta de 2003 y una de 2011 no se parecen en nada:
///
/// - `mpg`, `mpeg` — MPEG-1 de las compactas de 2000–2006 (DSC-P, DSC-W,
///   DSC-S, DSC-H1). Sin esto, esas tarjetas enseñan las fotos y
///   **esconden todos los vídeos**, que es el peor fallo posible: el
///   usuario no ve que falta nada.
/// - `mp4` — MPEG-4 de la generación de la DSC-H70 (2011, 720p).
/// - `mts`, `m2ts` — AVCHD de los modelos que lo traen. Ojo para el
///   escáner: **no viven en `DCIM/`** sino en `AVCHD/BDMV/STREAM/`, así
///   que el walker no puede limitarse a `DCIM/`.
/// - `avi` — MJPEG; poco Sony y mucho de todo lo demás. El SPEC ya lo
///   pedía y el §33 dice que no se asuma almacenamiento solo Sony.
/// - `mod` — JVC y Canon antiguas; es MPEG-2 con otro nombre
///   (`PLAN.md` §6). Ojo: `.mod` es vídeo, `.modd` es un sidecar de Sony.
///   Se parecen en el nombre y no tienen nada que ver.
const VIDEO_EXTENSIONS: &[&str] =
    &["mp4", "mov", "avi", "m4v", "mkv", "mpg", "mpeg", "mts", "m2ts", "mod"];

/// Acompañantes que **no** son medios y no deben aparecer en la
/// biblioteca. No hace falta listarlos para excluirlos —cualquier cosa
/// fuera de las dos listas ya cae en `Unsupported`— pero están aquí con
/// nombre para que una prueba lo fije: son justo los que parecen medios.
///
/// `thm` es el JPEG de 160×120 que Sony y Canon dejan junto a cada vídeo
/// (`MOV001.AVI` + `MOV001.THM`), y `modd` / `moff` son los sidecar de
/// metadatos que Sony escribe junto a sus MP4. Colarlos duplicaría cada
/// vídeo en la cuadrícula.
///
/// Que no sea biblioteca no quiere decir que no sirva: `PLAN.md` §6 usa
/// el `.THM` como miniatura del vídeo, que resuelve buena parte del
/// problema sin ffmpeg. Eso lo hará `thumbnail/sidecar.rs` buscándolo por nombre
/// hermano — no se muestra como foto, se consume.
#[cfg(test)]
const SIDECAR_EXTENSIONS: &[&str] = &["thm", "modd", "moff"];

/// Los tres estados del SPEC §8, literalmente.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum MediaKind {
    Image,
    Video,
    Unsupported,
}

impl MediaKind {
    pub fn is_supported(self) -> bool {
        !matches!(self, Self::Unsupported)
    }
}

/// Lo que cruza el IPC en `get_supported_formats()`.
#[derive(Debug, Clone, Serialize)]
pub struct SupportedFormats {
    pub images: Vec<String>,
    pub videos: Vec<String>,
}

/// Normaliza una extensión suelta. Las cámaras escriben en mayúsculas
/// (`DSC01234.JPG`), así que sin esto no se reconocería ni un archivo.
fn normalize(ext: &str) -> String {
    ext.trim_start_matches('.').to_ascii_lowercase()
}

/// El tipo de una extensión suelta, con o sin punto, en cualquier caja.
pub fn kind_for_extension(ext: &str) -> MediaKind {
    let ext = normalize(ext);
    if IMAGE_EXTENSIONS.contains(&ext.as_str()) || RAW_EXTENSIONS.contains(&ext.as_str()) {
        MediaKind::Image
    } else if VIDEO_EXTENSIONS.contains(&ext.as_str()) {
        MediaKind::Video
    } else {
        MediaKind::Unsupported
    }
}

/// El tipo de un archivo.
///
/// Un nombre sin extensión, o con una extensión que no es UTF-8 válido,
/// cae en `Unsupported` sin dramatizar: el escaneo lo salta y sigue.
pub fn kind_for_path(path: &Path) -> MediaKind {
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) => kind_for_extension(ext),
        None => MediaKind::Unsupported,
    }
}

/// Atajo para el walker.
pub fn is_supported(path: &Path) -> bool {
    kind_for_path(path).is_supported()
}

fn has_extension(path: &Path, list: &[&str]) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|ext| list.contains(&normalize(ext).as_str()))
}

pub fn is_raw(path: &Path) -> bool {
    has_extension(path, RAW_EXTENSIONS)
}

pub fn is_heic(path: &Path) -> bool {
    has_extension(path, &["heic", "heif", "hif"])
}

/// ¿Lo pinta el visor tal cual? Lo que no, se le convierte (`media::photo`).
pub fn shows_in_browser(path: &Path) -> bool {
    has_extension(path, &["jpg", "jpeg", "mpo", "png", "webp"])
}

/// La lista que se manda al frontend. Se construye aquí para que no haya
/// forma de que el otro lado invente una.
pub fn supported_formats() -> SupportedFormats {
    SupportedFormats {
        images: IMAGE_EXTENSIONS.iter().chain(RAW_EXTENSIONS).map(|s| s.to_string()).collect(),
        videos: VIDEO_EXTENSIONS.iter().map(|s| s.to_string()).collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn recognizes_every_format_the_spec_lists() {
        for ext in ["jpg", "jpeg", "png", "webp", "heic", "tiff"] {
            assert_eq!(kind_for_extension(ext), MediaKind::Image, "{ext}");
        }
        for ext in ["mp4", "mov", "avi", "m4v", "mkv"] {
            assert_eq!(kind_for_extension(ext), MediaKind::Video, "{ext}");
        }
    }

    /// Una foto que el visor no pinta tiene que pasar por la conversión, y
    /// una que sí no debe perder calidad pasando.
    #[test]
    fn only_what_a_browser_cannot_show_is_converted() {
        for ext in ["heic", "tif", "arw", "CR2", "nef"] {
            let p = PathBuf::from(format!("X.{ext}"));
            assert_eq!(kind_for_path(&p), MediaKind::Image, "{ext}");
            assert!(!shows_in_browser(&p), "{ext}");
        }
        for ext in ["JPG", "mpo", "png"] {
            assert!(shows_in_browser(&PathBuf::from(format!("X.{ext}"))), "{ext}");
        }
    }

    /// `.mod` es vídeo de JVC/Canon; `.modd` es un sidecar de Sony. Se
    /// parecen en el nombre y acaban en sitios opuestos.
    #[test]
    fn mod_is_video_but_modd_is_a_sidecar() {
        assert_eq!(kind_for_path(&PathBuf::from("MOV001.MOD")), MediaKind::Video);
        assert_eq!(kind_for_path(&PathBuf::from("MAH00001.MODD")), MediaKind::Unsupported);
    }

    /// Sin esto no se reconocería un solo archivo de cámara real.
    #[test]
    fn uppercase_extensions_work() {
        let p = PathBuf::from(r"E:\DCIM\100MSDCF\DSC01234.JPG");
        assert_eq!(kind_for_path(&p), MediaKind::Image);
        assert_eq!(kind_for_extension("MP4"), MediaKind::Video);
        assert_eq!(kind_for_extension("JpEg"), MediaKind::Image);
    }

    #[test]
    fn leading_dot_is_optional() {
        assert_eq!(kind_for_extension(".jpg"), kind_for_extension("jpg"));
    }

    #[test]
    fn rejects_what_isnt_media() {
        for name in ["notes.txt", "THUMBS.DB", "archivo", ".hidden", "DSC01234"] {
            let p = PathBuf::from(name);
            assert_eq!(kind_for_path(&p), MediaKind::Unsupported, "{name}");
            assert!(!is_supported(&p));
        }
    }

    /// El `.cvpart` es la marca de copia a medias. Que caiga en
    /// `Unsupported` es lo que impide que una importación interrumpida
    /// deje basura visible en la biblioteca.
    #[test]
    fn partial_copies_are_not_media() {
        assert!(!is_supported(&PathBuf::from("DSC01234.JPG.cvpart")));
    }

    /// Una tarjeta por generación de Cyber-shot. Si alguna de estas
    /// líneas se rompe, esa cámara enseña las fotos y esconde los vídeos
    /// —o al revés— sin decir nada, que es el fallo que no se ve.
    #[test]
    fn covers_the_cybershot_line_end_to_end() {
        let cases: &[(&str, MediaKind, &str)] = &[
            // 2000–2006: DSC-P, DSC-W, DSC-S, DSC-H1. MPEG-1.
            ("DCIM/100MSDCF/DSC00001.JPG", MediaKind::Image, "compacta temprana"),
            ("MSSONY/MOML0001/MOV00001.MPG", MediaKind::Video, "MPEG-1 temprano"),
            // 2011: DSC-H70, 16 Mpx, 720p en MPEG-4.
            ("DCIM/100MSDCF/DSC01234.JPG", MediaKind::Image, "H70 fija"),
            ("MP_ROOT/100ANV01/MAH00001.MP4", MediaKind::Video, "H70 vídeo"),
            // Modelos con 3D Sweep Panorama.
            ("DCIM/100MSDCF/DSC01235.MPO", MediaKind::Image, "par estéreo"),
            // Modelos con AVCHD: fuera de DCIM.
            ("AVCHD/BDMV/STREAM/00000.MTS", MediaKind::Video, "AVCHD"),
        ];

        for (path, expected, what) in cases {
            assert_eq!(kind_for_path(&PathBuf::from(path)), *expected, "{what}: {path}");
        }
    }

    /// Los acompañantes que la cámara deja al lado del vídeo. Si entraran,
    /// cada vídeo saldría por duplicado en la cuadrícula.
    #[test]
    fn sidecars_never_enter_the_library() {
        for ext in SIDECAR_EXTENSIONS {
            let p = PathBuf::from(format!("MAH00001.{ext}"));
            assert_eq!(kind_for_path(&p), MediaKind::Unsupported, "{ext}");
        }
    }

    #[test]
    fn no_extension_is_listed_twice() {
        let mut all: Vec<&str> =
            IMAGE_EXTENSIONS.iter().chain(RAW_EXTENSIONS).chain(VIDEO_EXTENSIONS).copied().collect();
        let total = all.len();
        all.sort_unstable();
        all.dedup();
        assert_eq!(all.len(), total, "extensión repetida entre imagen y vídeo");
    }

    #[test]
    fn every_extension_is_already_normalized() {
        for ext in IMAGE_EXTENSIONS.iter().chain(RAW_EXTENSIONS).chain(VIDEO_EXTENSIONS) {
            assert_eq!(*ext, ext.to_ascii_lowercase(), "{ext} no está en minúsculas");
            assert!(!ext.starts_with('.'), "{ext} lleva punto");
        }
    }

    #[test]
    fn the_wire_format_is_lowercase_and_complete() {
        let json = serde_json::to_value(supported_formats()).unwrap();
        assert_eq!(json["images"][0], "jpg");
        assert_eq!(json["images"].as_array().unwrap().len(), IMAGE_EXTENSIONS.len() + RAW_EXTENSIONS.len());
        assert_eq!(json["videos"].as_array().unwrap().len(), VIDEO_EXTENSIONS.len());
    }

    /// Los tres nombres del SPEC §8, tal cual los espera el frontend.
    #[test]
    fn media_kind_serializes_as_the_spec_names_it() {
        assert_eq!(serde_json::to_value(MediaKind::Image).unwrap(), "image");
        assert_eq!(serde_json::to_value(MediaKind::Video).unwrap(), "video");
        assert_eq!(serde_json::to_value(MediaKind::Unsupported).unwrap(), "unsupported");
    }
}
