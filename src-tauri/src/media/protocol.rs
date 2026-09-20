//! El esquema `cvthumb://`.
//!
//! `PLAN.md` §2.1 lo llama la decisión más importante del proyecto para
//! el rendimiento, y la alternativa explica por qué: `get_thumbnail(path)
//! -> Vec<u8>` pintado en base64 infla los bytes un 33 %, obliga a
//! `JSON.parse` de megabytes en el hilo principal y deja al navegador sin
//! poder cachear ni decodificar en paralelo.
//!
//! Con un esquema propio, un `<img src="cvthumb://…" loading="lazy">` le
//! devuelve a WebView2 todo lo que ya sabe hacer: decodificar fuera del
//! hilo principal, cachear en memoria, y **cancelar la petición solo**
//! cuando el `<img>` se desmonta al hacer scroll.
//!
//! ```text
//! http://cvthumb.localhost/256/E%3A%5CDCIM%5C100MSDCF%5CDSC01234.JPG
//!        └───────┬───────┘ └┬┘ └──────────────┬─────────────────────┘
//!            autoridad    tamaño        ruta percent-encoded
//! ```
//!
//! La autoridad tiene esa forma porque **en Windows WebView2 no atiende
//! esquemas propios**. Tauri los sirve por `http://<esquema>.localhost`,
//! y pedirlos como `cvthumb://` deja la galería en blanco sin un solo
//! error visible. Fuera de Windows sí llega como `cvthumb://localhost/…`
//! y el handler acepta las dos formas.
//!
//! # Lo que no se sirve
//!
//! El handler recibe una ruta arbitraria desde la página, así que filtra
//! antes de abrir nada:
//!
//! - el tamaño tiene que caer dentro del rango permitido; si no, un
//!   `…/99999/…` pediría redimensionar a 99999 px;
//! - la extensión tiene que ser decodificable, así que esto **solo puede
//!   leer imágenes** — no un `.env`, no un `.exe`, no un documento.
//!
//! Y solo lee. Lo único que se escribe es la miniatura, y va a la caché
//! por una ruta que sale de un hash (`cache::store`).

use std::path::PathBuf;

use tauri::http::{Request, Response, StatusCode};
use tauri::{AppHandle, Manager, UriSchemeResponder};

use crate::cache::key::cache_key;
use crate::cache::store::ThumbCache;
use crate::error::CvError;
use crate::media::thumbnail;

pub const SCHEME: &str = "cvthumb";

/// Lo que pide una URL, ya validado.
struct ThumbRequest {
    path: PathBuf,
    target: u32,
}

/// Devuelve lo que sigue a la autoridad, sea cual sea la forma.
///
/// Hay dos, y no por gusto: **en Windows WebView2 no atiende esquemas
/// propios**, así que Tauri los sirve por `http://cvthumb.localhost/…`.
/// En el resto de plataformas sí llega como `cvthumb://localhost/…`. Es
/// la misma bifurcación que hace `convertFileSrc` en el runtime, y
/// aceptar las dos evita que el handler dependa de en qué sistema corre.
fn after_authority(uri: &str) -> Option<&str> {
    for prefix in ["http://cvthumb.localhost/", "https://cvthumb.localhost/"] {
        if let Some(rest) = uri.strip_prefix(prefix) {
            return Some(rest);
        }
    }

    let rest = uri.strip_prefix("cvthumb://")?;
    // El host no se usa, pero tiene que estar y no puede ir vacío: si no,
    // `cvthumb:///256/…` sería tan válida como la forma buena y habría
    // dos maneras de escribir la misma URL.
    let (host, rest) = rest.split_once('/')?;
    if host.is_empty() {
        return None;
    }
    Some(rest)
}

/// `<autoridad>/<tamaño>/<ruta percent-encoded>`.
///
/// Devuelve `None` si algo no cuadra, y quien llama contesta 400. No se
/// distingue entre "mal formada" y "tamaño no permitido": desde la página
/// las dos son el mismo error de programación, y detallarlo solo daría
/// información a quien trastee.
fn parse(uri: &str) -> Option<ThumbRequest> {
    let rest = after_authority(uri)?;
    let (size, encoded) = rest.split_once('/')?;

    let target: u32 = size.parse().ok()?;
    if !thumbnail::is_valid_size(target) {
        return None;
    }

    let decoded = urlencoding::decode(encoded).ok()?;
    if decoded.is_empty() {
        return None;
    }

    let path = PathBuf::from(decoded.as_ref());
    // El filtro que limita esto a imágenes.
    if !crate::media::formats::can_decode(&path) {
        return None;
    }

    Some(ThumbRequest { path, target })
}

fn reply(responder: UriSchemeResponder, status: StatusCode, body: Vec<u8>) {
    let response = Response::builder()
        .status(status)
        .header("Content-Type", "image/jpeg")
        /* La miniatura es inmutable por construcción: si el original
         * cambia, cambia el mtime, cambia la clave y la URL pide otra
         * cosa. Así que el WebView puede quedársela sin revalidar. */
        .header("Cache-Control", "public, max-age=31536000, immutable")
        .body(body)
        .expect("la respuesta se construye con valores fijos");

    responder.respond(response);
}

/// El handler. Se registra en `lib.rs`.
///
/// Todo el trabajo va a `spawn_blocking`: leer un JPEG de 12 Mpx y
/// redimensionarlo son 40–150 ms, y hacerlos en el hilo del runtime
/// congelaría la interfaz mientras se hace scroll — justo cuando más se
/// nota.
pub fn handle(app: &AppHandle, request: Request<Vec<u8>>, responder: UriSchemeResponder) {
    let Some(parsed) = parse(&request.uri().to_string()) else {
        reply(responder, StatusCode::BAD_REQUEST, Vec::new());
        return;
    };

    /* LOCAL y no roaming. En un equipo de dominio, `app_data_dir()` cae
     * en `AppData\Roaming`, que Windows sincroniza contra el servidor al
     * iniciar y cerrar sesión — y esta carpeta tiene un presupuesto de
     * 512 MB de miniaturas regenerables. `PLAN.md` §8 ya decía
     * `%LOCALAPPDATA%`. */
    let Ok(app_data) = app.path().app_local_data_dir() else {
        reply(responder, StatusCode::INTERNAL_SERVER_ERROR, Vec::new());
        return;
    };

    tauri::async_runtime::spawn_blocking(move || {
        match serve(&ThumbCache::new(&app_data), &parsed) {
            Ok(bytes) => reply(responder, StatusCode::OK, bytes),
            /* 404 y no 500: para el `<img>` las dos son la imagen rota
             * que la celda ya sabe sustituir por la miniatura de error.
             * El motivo real ya viajó al log dentro del CvError. */
            Err(_) => reply(responder, StatusCode::NOT_FOUND, Vec::new()),
        }
    });
}

/// Nivel 1 de la cascada (caché) y, si falla, nivel 4 (generar).
fn serve(cache: &ThumbCache, request: &ThumbRequest) -> Result<Vec<u8>, CvError> {
    let metadata = std::fs::metadata(&request.path)
        .map_err(|e| CvError::from_io(&request.path, &e))?;

    let mtime = metadata
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    let key = cache_key(&request.path, mtime, metadata.len(), request.target);

    if let Some(hit) = cache.get(&key) {
        return Ok(hit);
    }

    let bytes = thumbnail::generate(&request.path, request.target)?;

    /* Que no se pueda guardar no invalida la miniatura: se sirve igual y
     * se regenerará la próxima vez. Un disco lleno hace la galería lenta,
     * no rota. */
    let _ = cache.put(&key, &bytes);

    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// La forma de Windows, que es la que usa la aplicación de verdad.
    fn uri(size: &str, path: &str) -> String {
        format!("http://cvthumb.localhost/{size}/{}", urlencoding::encode(path))
    }

    /// La forma del resto de plataformas.
    fn uri_scheme(size: &str, path: &str) -> String {
        format!("cvthumb://localhost/{size}/{}", urlencoding::encode(path))
    }

    /// El fallo que dejó la galería en blanco: en Windows, WebView2 no
    /// atiende `cvthumb://`, y Tauri sirve el esquema por
    /// `http://cvthumb.localhost`. El handler tiene que entender las dos.
    #[test]
    fn understands_both_platform_forms() {
        let path = r"E:\DCIM\100MSDCF\DSC01234.JPG";

        for url in [uri("256", path), uri_scheme("256", path)] {
            let parsed = parse(&url).expect(&url);
            assert_eq!(parsed.target, 256);
            assert_eq!(parsed.path, PathBuf::from(path));
        }
    }

    #[test]
    fn parses_a_well_formed_url() {
        let parsed = parse(&uri("256", r"E:\DCIM\100MSDCF\DSC01234.JPG")).unwrap();

        assert_eq!(parsed.target, 256);
        assert_eq!(parsed.path, PathBuf::from(r"E:\DCIM\100MSDCF\DSC01234.JPG"));
    }

    /// Las rutas de Windows van llenas de `\` y `:`, y las de cámara
    /// pueden traer acentos o kanji.
    #[test]
    fn survives_real_windows_paths() {
        for path in [
            r"E:\DCIM\100MSDCF\DSC01234.JPG",
            r"C:\Users\Admin\Mis imágenes\foto.jpg",
            r"E:\写真\DSC01234.JPG",
            r"C:\carpeta con espacios\a#b&c.png",
        ] {
            let parsed = parse(&uri("192", path)).unwrap();
            assert_eq!(parsed.path, PathBuf::from(path), "{path}");
        }
    }

    /// Cualquier tamaño del rango, que es lo que permite pedir justo lo
    /// que se va a dibujar sin que el navegador reescale.
    #[test]
    fn accepts_any_size_inside_the_range() {
        for size in [thumbnail::MIN_THUMB, 128, 448, 672, 896, thumbnail::MAX_THUMB] {
            assert!(parse(&uri(&size.to_string(), "a.jpg")).is_some(), "{size}");
        }
    }

    /// Sin esto, una URL pediría redimensionar a 99999 px.
    #[test]
    fn rejects_sizes_outside_the_range() {
        let too_big = (thumbnail::MAX_THUMB + 1).to_string();
        for size in ["0", "1", "63", &too_big, "99999", "-1", "abc", ""] {
            assert!(parse(&uri(size, "a.jpg")).is_none(), "{size}");
        }
    }

    /// El filtro que convierte esto en un lector de imágenes y no en un
    /// lector de archivos.
    #[test]
    fn refuses_anything_it_could_not_decode() {
        for path in [
            r"C:\Users\Admin\.env",
            r"C:\Windows\System32\config\SAM",
            r"C:\app\secrets.json",
            r"C:\a.exe",
            r"E:\DCIM\MOV001.MP4",
            r"E:\DCIM\IMG_0001.HEIC",
            r"C:\sin-extension",
        ] {
            assert!(parse(&uri("256", path)).is_none(), "{path}");
        }
    }

    #[test]
    fn rejects_malformed_urls() {
        for bad in [
            "cvthumb://localhost/256",
            "cvthumb://localhost",
            "cvthumb://",
            "cvthumb:///256/a.jpg",
            "http://local/256/a.jpg",
            "http://otracosa.localhost/256/a.jpg",
            "",
        ] {
            assert!(parse(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn an_empty_path_is_rejected() {
        assert!(parse("http://cvthumb.localhost/256/").is_none());
    }
}
