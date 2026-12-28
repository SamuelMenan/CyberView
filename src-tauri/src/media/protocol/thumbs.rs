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

use tauri::http::{Request, Response, StatusCode};
use tauri::{AppHandle, Manager, UriSchemeResponder};

use super::{after_authority, media_path};
use crate::cache::store::ThumbCache;
use crate::media::cascade::{serve, Source, ThumbRequest};
use crate::media::thumbnail::{is_valid_size, Shape};
use crate::state::AppState;

pub const SCHEME: &str = "cvthumb";

/// `<autoridad>/[whole/]<tamaño>/<ruta percent-encoded>`.
///
/// El segmento `whole` es opcional y pide la imagen ENTERA en vez del
/// cuadrado recortado. Lo usa el visor para el fotograma de un vídeo que
/// no se puede decodificar: ahí recortar se lleva por delante casi la
/// mitad del ancho de un 16:9. La cuadrícula no lo pone, porque ella sí
/// dibuja cuadrados.
///
/// Va como segmento y no como sufijo del tamaño (`256w`) para que siga
/// habiendo **una** forma de escribir cada URL: un parámetro pegado al
/// número invita a `256W`, `256-w` y a discutir cuál vale.
///
/// Devuelve `None` si algo no cuadra, y quien llama contesta 400. No se
/// distingue entre "mal formada" y "tamaño no permitido": desde la página
/// las dos son el mismo error de programación, y detallarlo solo daría
/// información a quien trastee.
fn parse(uri: &str) -> Option<ThumbRequest> {
    let rest = after_authority(uri, SCHEME)?;

    /* `preview/` antes que `whole/`: el visor nunca pide vista previa, así
     * que los dos segmentos no se combinan y el orden solo tiene que ser
     * estable. */
    let (source, rest) = match rest.strip_prefix("preview/") {
        Some(rest) => (Source::Preview, rest),
        None => (Source::Full, rest),
    };

    let (shape, rest) = match rest.strip_prefix("whole/") {
        Some(rest) => (Shape::Whole, rest),
        None => (Shape::Square, rest),
    };

    /* Tras el `?` va el escaneo del que sale la petición: dos tarjetas con la
     * misma letra y los mismos nombres no son las mismas fotos. */
    let rest = rest.split('?').next()?;
    let (size, encoded) = rest.split_once('/')?;

    let target: u32 = size.parse().ok()?;
    if !is_valid_size(target) {
        return None;
    }

    let path = media_path(encoded)?;
    Some(ThumbRequest { path, target, shape, source })
}

fn reply(responder: UriSchemeResponder, status: StatusCode, body: Vec<u8>) {
    /* Un fallo NO se cachea, y esta distinción costó una celda rota.
     *
     * Antes toda respuesta salía con `immutable` y un año de validez,
     * incluidos los 404. Una miniatura que falló una vez —la tarjeta
     * parpadeó, el archivo estaba abierto por otro, el decodificador se
     * atragantó— se quedaba rota en el WebView **para siempre**, porque
     * ya no se volvía a pedir. Y la caché de disco tampoco guarda fallos,
     * así que bastaba con dejar preguntar.
     *
     * Una miniatura correcta sí es inmutable por construcción: si el
     * original cambia, cambia el mtime, cambia la clave y la URL pide otra
     * cosa. Así que esa el WebView puede quedársela sin revalidar. */
    let cache = if status.is_success() {
        "public, max-age=31536000, immutable"
    } else {
        "no-store"
    };

    let response = Response::builder()
        .status(status)
        .header("Content-Type", "image/jpeg")
        .header("Cache-Control", cache)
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

    let parsed_source = parsed.source;

    let work = move || {
        match serve(&ThumbCache::new(&app_data), &parsed) {
            Ok(bytes) => reply(responder, StatusCode::OK, bytes),
            /* 404 y no 500: para el `<img>` las dos son la imagen rota
             * que la celda ya sabe sustituir por la miniatura de error.
             * El motivo real ya viajó al log dentro del CvError. */
            Err(_) => reply(responder, StatusCode::NOT_FOUND, Vec::new()),
        }
    };

    /* Al pool, que acota cuántas decodificaciones corren a la vez y
     * atiende primero lo último pedido. Ver `media::pool`.
     *
     * Si por lo que sea no hay estado —no debería pasar: se registra
     * antes de que exista una ventana que pueda pedir nada— se cae al
     * hilo suelto de antes. Sin pool la galería va peor; sin miniaturas
     * no va. */
    /* La vista previa va por el carril rápido: cuesta un milisegundo y
     * existe para tapar el hueco MIENTRAS se decodifica la buena. Detrás
     * de once decodificaciones llegaría después que aquella, y entonces
     * no taparía nada. */
    match app.try_state::<AppState>() {
        Some(state) if parsed_source == Source::Preview => {
            state.thumb_pool().submit_first(work)
        }
        Some(state) => state.thumb_pool().submit(work),
        None => {
            tauri::async_runtime::spawn_blocking(work);
        }
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;
    use crate::media::thumbnail;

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
    /// Lo que esto protege: una ruta cualquiera mandada desde la página.
    /// La lista de formatos es el filtro, y sigue siéndolo.
    #[test]
    fn refuses_anything_that_is_not_media() {
        for path in [
            r"C:\Users\Admin\.env",
            r"C:\Windows\System32\config\SAM",
            r"C:\app\secrets.json",
            r"C:\a.exe",
            r"C:\sin-extension",
            // El `.THM` tampoco: no es biblioteca. Se llega a él desde su
            // vídeo, nunca por una URL.
            r"E:\DCIM\MOV001.THM",
        ] {
            assert!(parse(&uri("256", path)).is_none(), "{path}");
        }
    }

    /// El segmento `whole` pide la imagen entera en vez del cuadrado.
    #[test]
    fn understands_the_whole_segment() {
        let path = r"E:\DCIM\MOV001.MP4";

        let cuadrada = parse(&uri("256", path)).expect("cuadrada");
        assert_eq!(cuadrada.shape, Shape::Square);

        let entera = parse(&format!(
            "http://cvthumb.localhost/whole/256/{}",
            urlencoding::encode(path)
        ))
        .expect("entera");
        assert_eq!(entera.shape, Shape::Whole);
        assert_eq!(entera.target, 256);
        assert_eq!(entera.path, PathBuf::from(path));
    }

    /// Y el vídeo SÍ entra, que antes no.
    ///
    /// Aquí ponía que un `.MP4` se rechazaba, y era cierto mientras la
    /// única miniatura posible era decodificar el archivo. Con el nivel 2
    /// de la cascada el vídeo también tiene miniatura —la del `.THM` que
    /// dejó la cámara— así que rechazarlo en la puerta era rechazar la
    /// única que hay. Quién puede servir qué lo decide `serve`.
    #[test]
    fn accepts_video_now_that_the_sidecar_exists() {
        for path in [r"E:\DCIM\MOV001.MP4", r"E:\DCIM\MOV001.AVI"] {
            assert!(parse(&uri("256", path)).is_some(), "{path}");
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
