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
//! cvthumb://local/256/E%3A%5CDCIM%5C100MSDCF%5CDSC01234.JPG
//!           └─┬─┘ └┬┘ └──────────────┬─────────────────────┘
//!           host  tamaño        ruta percent-encoded
//! ```
//!
//! # Lo que no se sirve
//!
//! El handler recibe una ruta arbitraria desde la página, así que filtra
//! antes de abrir nada:
//!
//! - el tamaño tiene que ser uno de los tres del toolbar; si no, un
//!   `cvthumb://local/99999/…` pediría redimensionar a 99999 px;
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

/// `cvthumb://local/<tamaño>/<ruta percent-encoded>`.
///
/// Devuelve `None` si algo no cuadra, y quien llama contesta 400. No se
/// distingue entre "mal formada" y "tamaño no permitido": desde la página
/// las dos son el mismo error de programación, y detallarlo solo daría
/// información a quien trastee.
fn parse(uri: &str) -> Option<ThumbRequest> {
    let rest = uri.strip_prefix("cvthumb://")?;
    // El host (`local`) no se usa para nada, pero tiene que estar y no
    // puede ir vacío: si no, `cvthumb:///256/…` sería igual de válida que
    // la forma buena y habría dos maneras de escribir la misma URL.
    let (host, rest) = rest.split_once('/')?;
    if host.is_empty() {
        return None;
    }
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

    let Ok(app_data) = app.path().app_data_dir() else {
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

    fn uri(size: &str, path: &str) -> String {
        format!("cvthumb://local/{size}/{}", urlencoding::encode(path))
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

    #[test]
    fn accepts_the_three_toolbar_sizes() {
        for size in thumbnail::THUMB_SIZES {
            assert!(parse(&uri(&size.to_string(), "a.jpg")).is_some(), "{size}");
        }
    }

    /// Sin esto, una URL pediría redimensionar a 99999 px.
    #[test]
    fn rejects_sizes_outside_the_toolbar() {
        for size in ["0", "1", "255", "257", "99999", "-1", "abc", ""] {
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
            "cvthumb://local/256",
            "cvthumb://local",
            "cvthumb://",
            "cvthumb:///256/a.jpg",
            "http://local/256/a.jpg",
            "",
        ] {
            assert!(parse(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn an_empty_path_is_rejected() {
        assert!(parse("cvthumb://local/256/").is_none());
    }
}
