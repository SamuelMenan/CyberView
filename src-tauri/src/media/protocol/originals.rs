//! El esquema `cvmedia://`: el archivo ORIGINAL, tal cual está en la
//! tarjeta.
//!
//! `PLAN.md` §2.1 lo pide desde el principio y `AGENTS.md` lo dice sin
//! matices: los originales viajan por `cvmedia://` con soporte de Range,
//! **nunca** por IPC y nunca en base64. Para una foto de 12 Mpx el IPC ya
//! sería mala idea; para un vídeo de 800 MB es imposible — no hay forma
//! de buscar dentro de un `Vec<u8>` que primero hay que copiar entero.
//!
//! ```text
//! http://cvmedia.localhost/E%3A%5CDCIM%5C100MSDCF%5CDSC01234.JPG
//!        └───────┬────────┘ └──────────────┬─────────────────────┘
//!            autoridad               ruta percent-encoded
//! ```
//!
//! No lleva el segmento de tamaño de `cvthumb://`: aquí no se
//! redimensiona nada, se sirven los bytes que hay.
//!
//! # Range, y por qué la memoria está acotada
//!
//! `UriSchemeResponder` quiere un `Vec<u8>`, así que lo que se sirva hay
//! que materializarlo. Servir un vídeo entero sería meter 800 MB en RAM
//! para que el usuario vea los primeros diez segundos.
//!
//! Por eso se sirve por trozos y con tope:
//!
//! - con `Range`, se devuelve **como mucho `MAX_CHUNK`**, aunque se pidan
//!   más. Un 206 puede llevar menos de lo pedido mientras el
//!   `Content-Range` diga la verdad sobre lo que va dentro, y Chromium
//!   sigue pidiendo el resto sin rechistar. Es lo que acota la memoria.
//! - sin `Range` —un `<img>` normal— se lee el archivo entero, con un
//!   tope de `MAX_WHOLE` por si alguien apunta esto a un TIFF enorme.
//!   Pasado ese tope se manda el primer trozo como 206, para que un
//!   cliente que no pidió rango pueda seguir pidiéndolos.
//!
//!   Aquí ponía que los `<video>` no pasan por ahí porque "Chromium manda
//!   `Range: bytes=0-` en la primera petición de un elemento multimedia".
//!   Puede que sí, pero era una suposición sobre otro programa —y dentro
//!   de un esquema propio de WebView2, que no es Chromium a secas— y de
//!   ella colgaba que un vídeo de más de 64 MB se pudiera ver o no.
//!
//! # Lo que no se sirve
//!
//! La ruta llega desde la página, así que se filtra antes de abrir nada:
//! la extensión tiene que ser de un formato **soportado** (foto o vídeo).
//! Esto no puede leer un `.env`, ni un `.exe`, ni un documento.
//!
//! Y solo lee. No hay aquí una sola llamada que escriba, que es la
//! invariante de la tarjeta dicha en un archivo concreto.

use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use tauri::http::{Request, Response, StatusCode};
use tauri::{AppHandle, Manager, UriSchemeResponder};

use super::{after_authority, media_path};
use crate::cache::store::ThumbCache;
use crate::error::CvError;
use crate::media::formats::{self, MediaKind};
use crate::media::photo;
use crate::media::source::{self, Turn};

pub const SCHEME: &str = "cvmedia";

/// Lo máximo que se devuelve de una tacada ante un `Range`.
const MAX_CHUNK: u64 = 8 * 1024 * 1024;

/// Lo máximo que se lee entero cuando no hay `Range`.
const MAX_WHOLE: u64 = 64 * 1024 * 1024;

/// `<autoridad>/<ruta percent-encoded>`.
fn parse(uri: &str) -> Option<PathBuf> {
    let encoded = after_authority(uri, SCHEME)?;
    // Una query o un fragmento no forman parte de la ruta.
    let encoded = encoded.split(['?', '#']).next()?;
    media_path(encoded)
}

/// El tipo que declara la respuesta.
///
/// Se deduce de la extensión y no del contenido a propósito: leer bytes
/// mágicos obligaría a abrir el archivo antes de decidir si se sirve, y la
/// lista de extensiones ya es la única fuente de verdad (`formats`). Si
/// alguna vez no cuadra, el navegador lo detecta solo — es lo que hace con
/// cualquier servidor.
fn content_type(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();

    match ext.as_str() {
        "jpg" | "jpeg" | "mpo" => "image/jpeg",
        "png" => "image/png",
        "webp" => "image/webp",
        "heic" => "image/heic",
        "tif" | "tiff" => "image/tiff",
        // Un RAW de Sony. Ningún navegador lo pinta, y decirlo como
        // `octet-stream` es más honesto que prometer una imagen: el visor
        // enseña su aviso en vez de un hueco roto.
        "arw" => "application/octet-stream",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "avi" => "video/x-msvideo",
        "mkv" => "video/x-matroska",
        "mpg" | "mpeg" | "mod" => "video/mpeg",
        "mts" | "m2ts" => "video/mp2t",
        _ => "application/octet-stream",
    }
}

/// El primer rango de una cabecera `Range`, en la única forma que importa.
///
/// Solo se entiende `bytes=inicio-` y `bytes=inicio-fin`. Las demás —el
/// sufijo `bytes=-500` y las multiparte— devuelven `None` y se responden
/// como una petición sin rango: son legales, ningún reproductor las usa, e
/// implementarlas a medias sería peor que no hacerlo.
fn parse_range(header: &str, size: u64) -> Option<(u64, u64)> {
    let spec = header.trim().strip_prefix("bytes=")?;
    if spec.contains(',') {
        return None;
    }

    let (from, to) = spec.split_once('-')?;
    let start: u64 = from.trim().parse().ok()?;
    if start >= size {
        return None;
    }

    let end = match to.trim() {
        "" => size - 1,
        value => value.parse::<u64>().ok()?.min(size - 1),
    };
    if end < start {
        return None;
    }

    // El tope que acota la memoria. Devolver menos de lo pedido es legal
    // mientras el `Content-Range` lo diga.
    let end = end.min(start + MAX_CHUNK - 1);

    Some((start, end))
}

fn empty(responder: UriSchemeResponder, status: StatusCode) {
    let response = Response::builder()
        .status(status)
        .header("Accept-Ranges", "bytes")
        .body(Vec::new())
        .expect("la respuesta se construye con valores fijos");

    responder.respond(response);
}

/// Lee `[start, end]` del archivo. Solo abre y lee: nada escribe.
fn read_span(path: &Path, start: u64, end: u64) -> Result<Vec<u8>, CvError> {
    let length = end - start + 1;
    match source::read_part(path, start, length, Turn::Original) {
        /* Menos de lo anunciado en la cabecera: la tarjeta salió a medias. */
        Ok(bytes) if bytes.len() as u64 == length => Ok(bytes),
        Ok(_) => Err(CvError::from_io(path, &ErrorKind::UnexpectedEof.into())),
        Err(error) => Err(CvError::from_io(path, &error)),
    }
}

/// El handler. Se registra en `lib.rs`.
///
/// Todo el trabajo va a `spawn_blocking`: leer ocho megas de una tarjeta
/// SD puede tardar decenas de milisegundos, y hacerlo en el hilo del
/// runtime congelaría la interfaz justo mientras se pasan fotos.
pub fn handle(app: &AppHandle, request: Request<Vec<u8>>, responder: UriSchemeResponder) {
    let Some(path) = parse(&request.uri().to_string()) else {
        empty(responder, StatusCode::BAD_REQUEST);
        return;
    };

    let range = request
        .headers()
        .get("range")
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned);

    let cache = app.path().app_local_data_dir().map(|root| ThumbCache::new(&root));

    tauri::async_runtime::spawn_blocking(move || match respond(&path, range.as_deref(), cache.ok()) {
        Ok(response) => responder.respond(response),
        // 404 y no 500: para un `<img>` o un `<video>` las dos son lo
        // mismo, y la vista ya sabe enseñar su aviso. El motivo real viaja
        // dentro del CvError.
        Err(_) => empty(responder, StatusCode::NOT_FOUND),
    });
}

/// Una foto que el navegador no sabe abrir se le da convertida.
fn respond(path: &Path, range: Option<&str>, cache: Option<ThumbCache>) -> Result<Response<Vec<u8>>, CvError> {
    let convert = formats::kind_for_path(path) == MediaKind::Image && !formats::shows_in_browser(path);
    match cache {
        Some(cache) if convert => Ok(Response::builder()
            .header("Content-Type", "image/jpeg")
            .header("Cache-Control", KEEP)
            .body(photo::developed(path, &cache)?)
            .expect("la respuesta se construye con valores fijos")),
        _ => serve(path, range),
    }
}

/// Una hora: la dirección lleva el número del escaneo, y otra tarjeta es otra.
const KEEP: &str = "private, max-age=3600";

fn serve(path: &Path, range: Option<&str>) -> Result<Response<Vec<u8>>, CvError> {
    let metadata = std::fs::metadata(path).map_err(|e| CvError::from_io(path, &e))?;
    let size = metadata.len();

    let builder = Response::builder()
        .header("Content-Type", content_type(path))
        // Sin esto, Chromium ni intenta pedir rangos: se traga el vídeo
        // entero y además deja la barra de tiempo sin poder buscar.
        .header("Accept-Ranges", "bytes");

    let response = match range.and_then(|header| parse_range(header, size)) {
        Some((start, end)) => builder
            .status(StatusCode::PARTIAL_CONTENT)
            .header("Content-Range", format!("bytes {start}-{end}/{size}"))
            .body(read_span(path, start, end)?),
        None if size == 0 => builder.status(StatusCode::OK).body(Vec::new()),
        /* La que se dejó lista de antemano no se vuelve a leer de la tarjeta. */
        None if size <= MAX_CHUNK && formats::kind_for_path(path) == MediaKind::Image => builder
            .status(StatusCode::OK)
            .header("Cache-Control", KEEP)
            .body(source::read_all(path, Turn::Original).map_err(|e| CvError::from_io(path, &e))?),
        /* Sin `Range` y con un archivo grande: se manda el PRIMER TROZO
         * como 206, no un 413.
         *
         * Aquí se respondía `PAYLOAD_TOO_LARGE` con el cuerpo vacío, y eso
         * era el final de la conversación: un vídeo de más de 64 MB —o
         * sea, cualquier vídeo de verdad— quedaba imposible de ver si el
         * cliente no pedía rango en la primera petición. Y el comentario
         * de arriba daba por hecho que siempre lo pide ("Chromium manda
         * `Range: bytes=0-`"), que es una suposición sobre otro programa
         * dentro de un esquema propio de WebView2.
         *
         * Con el primer trozo, el cliente recibe la cabecera del archivo y
         * el `Content-Range` le dice cuánto mide el resto; a partir de ahí
         * pide rangos y todo sigue como siempre. Un 206 sin `Range` no es
         * lo que manda el RFC —dice que solo se responde a una petición
         * con rango— pero la alternativa aquí no es un 200 correcto: es
         * un archivo que no se puede abrir. Entre romper una regla de
         * forma y no servir el vídeo, se rompe la regla, y queda escrito
         * que es a propósito. */
        None if size > MAX_WHOLE => {
            let end = MAX_CHUNK - 1;
            builder
                .status(StatusCode::PARTIAL_CONTENT)
                .header("Content-Range", format!("bytes 0-{end}/{size}"))
                .body(read_span(path, 0, end)?)
        }
        None => builder
            .status(StatusCode::OK)
            .body(read_span(path, 0, size - 1)?),
    };

    Ok(response.expect("la respuesta se construye con valores fijos"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;

    fn uri(path: &str) -> String {
        format!("http://cvmedia.localhost/{}", urlencoding::encode(path))
    }

    /// Un archivo del tamaño que se pida, sin escribirlo entero: NTFS lo
    /// deja en ceros y no toca el disco por 70 MB de nada.
    struct BigFile(PathBuf);

    impl BigFile {
        fn new(name: &str, size: u64) -> Self {
            use std::sync::atomic::{AtomicUsize, Ordering};
            static N: AtomicUsize = AtomicUsize::new(0);
            let dir = std::env::temp_dir().join(format!(
                "cyberview-media-{}-{}",
                std::process::id(),
                N.fetch_add(1, Ordering::Relaxed)
            ));
            std::fs::create_dir_all(&dir).unwrap();
            let path = dir.join(name);
            let file = File::create(&path).unwrap();
            file.set_len(size).unwrap();
            Self(path)
        }
    }

    impl Drop for BigFile {
        fn drop(&mut self) {
            if let Some(dir) = self.0.parent() {
                let _ = std::fs::remove_dir_all(dir);
            }
        }
    }

    /// Un vídeo grande pedido SIN `Range` tiene que poder empezar a verse.
    ///
    /// Aquí se respondía `413` con el cuerpo vacío, así que cualquier vídeo
    /// de más de 64 MB —o sea, cualquier vídeo de verdad— era imposible de
    /// abrir para un cliente que no pidiera rango en la primera petición.
    /// Ahora se manda el primer trozo como 206 y el `Content-Range` dice
    /// cuánto queda, que es lo que el cliente necesita para seguir.
    #[test]
    fn a_big_video_without_range_still_starts() {
        let size = MAX_WHOLE + 1;
        let file = BigFile::new("MAH00123.MP4", size);

        let response = serve(&file.0, None).unwrap();

        assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(
            response.headers().get("Content-Range").unwrap(),
            &format!("bytes 0-{}/{size}", MAX_CHUNK - 1)
        );
        assert_eq!(response.body().len() as u64, MAX_CHUNK);
        assert_eq!(response.headers().get("Content-Type").unwrap(), "video/mp4");
    }

    /// Y uno pequeño sigue saliendo entero de una vez: no se ha cambiado
    /// el caso normal por arreglar el grande.
    #[test]
    fn a_small_file_without_range_comes_whole() {
        let file = BigFile::new("DSC01234.JPG", 1024);

        let response = serve(&file.0, None).unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.body().len(), 1024);
    }

    fn uri_scheme(path: &str) -> String {
        format!("cvmedia://localhost/{}", urlencoding::encode(path))
    }

    /// El fallo que dejó la galería en blanco con `cvthumb`, y que aquí
    /// habría dejado el visor en negro: en Windows, WebView2 no atiende
    /// `cvmedia://` y Tauri lo sirve por `http://cvmedia.localhost`.
    #[test]
    fn understands_both_platform_forms() {
        let path = r"E:\DCIM\100MSDCF\DSC01234.JPG";

        for url in [uri(path), uri_scheme(path)] {
            assert_eq!(parse(&url).expect(&url), PathBuf::from(path));
        }
    }

    #[test]
    fn survives_real_windows_paths() {
        for path in [
            r"E:\DCIM\100MSDCF\DSC01234.JPG",
            r"C:\Users\Admin\Mis imágenes\foto.jpg",
            r"E:\写真\DSC01234.JPG",
            r"C:\carpeta con espacios\a#b&c.png",
        ] {
            assert_eq!(parse(&uri(path)).unwrap(), PathBuf::from(path), "{path}");
        }
    }

    /// A diferencia de `cvthumb`, aquí sí entran los vídeos: es lo que
    /// hace falta para reproducirlos.
    #[test]
    fn serves_videos_too() {
        for path in [r"E:\DCIM\MOV001.MP4", r"E:\PRIVATE\MAH00001.MTS"] {
            assert!(parse(&uri(path)).is_some(), "{path}");
        }
    }

    /// El filtro que convierte esto en un lector de medios y no en un
    /// lector de archivos.
    #[test]
    fn refuses_anything_that_is_not_media() {
        for path in [
            r"C:\Users\Admin\.env",
            r"C:\Windows\System32\config\SAM",
            r"C:\app\secrets.json",
            r"C:\a.exe",
            r"C:\sin-extension",
            r"E:\DCIM\DSC01234.THM",
        ] {
            assert!(parse(&uri(path)).is_none(), "{path}");
        }
    }

    #[test]
    fn rejects_malformed_urls() {
        for bad in [
            "cvmedia://localhost",
            "cvmedia://",
            "cvmedia:///a.jpg",
            "http://local/a.jpg",
            "http://otracosa.localhost/a.jpg",
            "http://cvmedia.localhost/",
            "",
        ] {
            assert!(parse(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn reads_an_open_ended_range() {
        assert_eq!(parse_range("bytes=0-", 1000), Some((0, 999)));
        assert_eq!(parse_range("bytes=500-", 1000), Some((500, 999)));
    }

    #[test]
    fn reads_a_closed_range() {
        assert_eq!(parse_range("bytes=0-99", 1000), Some((0, 99)));
        // El final se recorta al tamaño real, que es lo que hace un
        // reproductor al pedir de más cerca del final.
        assert_eq!(parse_range("bytes=900-5000", 1000), Some((900, 999)));
    }

    /// Lo que acota la memoria: un `bytes=0-` sobre un vídeo de 800 MB no
    /// puede devolver 800 MB.
    #[test]
    fn never_serves_more_than_the_chunk() {
        let huge = 800 * 1024 * 1024;
        let (start, end) = parse_range("bytes=0-", huge).unwrap();

        assert_eq!(start, 0);
        assert_eq!(end, MAX_CHUNK - 1);
        assert_eq!(end - start + 1, MAX_CHUNK);
    }

    #[test]
    fn rejects_ranges_it_does_not_implement() {
        for header in ["bytes=-500", "bytes=0-99,200-299", "items=0-99", "0-99", ""] {
            assert!(parse_range(header, 1000).is_none(), "{header}");
        }
    }

    /// Pedir más allá del final no es un trozo: quien llama lo trata como
    /// una petición sin rango y sirve desde el principio.
    #[test]
    fn rejects_a_start_past_the_end() {
        assert!(parse_range("bytes=1000-", 1000).is_none());
        assert!(parse_range("bytes=5000-6000", 1000).is_none());
    }

    #[test]
    fn declares_the_type_from_the_extension() {
        for (path, expected) in [
            ("a.JPG", "image/jpeg"),
            ("a.png", "image/png"),
            ("a.MP4", "video/mp4"),
            ("a.mov", "video/quicktime"),
            ("a.mts", "video/mp2t"),
            ("a.arw", "application/octet-stream"),
        ] {
            assert_eq!(content_type(Path::new(path)), expected, "{path}");
        }
    }
}
