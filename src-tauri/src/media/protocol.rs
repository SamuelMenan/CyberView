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
use crate::media::shell_thumb;
use crate::state::AppState;
use crate::media::thumbnail::{self, Shape};

pub const SCHEME: &str = "cvthumb";

/// De dónde salen los píxeles.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Source {
    /// La imagen de verdad. Cuesta ~64 ms por foto de 16 Mpx.
    Full,
    /// La vista previa que la cámara dejó en el EXIF. Cuesta ~1 ms.
    ///
    /// Es la primera pasada de la cuadrícula: se lee la cabecera del
    /// archivo —20-30 KB de 6 MB— y se saca el JPEG de 160×120 del IFD1,
    /// **sin decodificar la imagen principal**. Ahí está el ahorro real:
    /// no es la E/S, es que la decodificación de entropía del flujo
    /// completo, que son 55 de los 64 ms, no llega a ocurrir.
    Preview,
}

/// Lo que pide una URL, ya validado.
struct ThumbRequest {
    path: PathBuf,
    target: u32,
    /// Cuadrada para la cuadrícula, entera para el visor. Ver `parse`.
    shape: Shape,
    source: Source,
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
    let rest = after_authority(uri)?;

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
    /* El filtro que limita esto a MEDIOS, no a imágenes.
     *
     * El vídeo entra porque también tiene miniatura: la del `.THM` que
     * dejó la cámara (nivel 2 de la cascada). Quién sirve qué lo decide
     * `serve`; aquí solo se comprueba que la ruta que manda la página sea
     * de un formato soportado, que es lo que impide que esto lea un
     * `.env` o un `.exe`. */
    if !crate::media::formats::is_supported(&path) {
        return None;
    }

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

/// Cuánto se lee del archivo para buscarle la vista previa.
///
/// El EXIF va al principio, siempre. En la Sony que se midió ocupa 21 KB
/// de un archivo de 6 MB; un cuarto de mega deja sitio de sobra para
/// cámaras que guardan vistas previas más grandes, y sigue siendo 25
/// veces menos que leer la foto entera.
///
/// Si la vista previa no cabe en este trozo no se busca más lejos: se
/// contesta 404 y la celda espera a la miniatura de verdad, que ya está
/// en camino. Es una primera pasada, no una garantía.
const PREVIEW_HEAD: usize = 256 * 1024;

/// La primera pasada de la cuadrícula: la vista previa del EXIF.
///
/// **No pasa por la caché de disco**, y es deliberado: son 2-3 KB que se
/// regeneran en un milisegundo, así que abrir el archivo de caché costaría
/// más que rehacerla, y guardarlas metería cientos de archivos diminutos
/// en un presupuesto de 512 MB pensado para otra cosa.
fn serve_preview(request: &ThumbRequest) -> Result<Vec<u8>, CvError> {
    use std::io::Read;

    let file = std::fs::File::open(&request.path)
        .map_err(|e| CvError::from_io(&request.path, &e))?;

    /* Solo la cabecera. Aquí está el ahorro: no leer los 6 MB significa
     * que la decodificación de entropía del flujo completo —55 de los 64
     * ms de una miniatura normal— ni siquiera se plantea. */
    let mut head = Vec::with_capacity(PREVIEW_HEAD);
    file.take(PREVIEW_HEAD as u64)
        .read_to_end(&mut head)
        .map_err(|e| CvError::from_io(&request.path, &e))?;

    thumbnail::generate_from_preview(&head, &request.path, request.target, request.shape)
}

/// Nivel 1 de la cascada (caché) y, si falla, el 2 o el 4 según qué sea.
fn serve(cache: &ThumbCache, request: &ThumbRequest) -> Result<Vec<u8>, CvError> {
    if request.source == Source::Preview {
        return serve_preview(request);
    }

    let metadata = std::fs::metadata(&request.path)
        .map_err(|e| CvError::from_io(&request.path, &e))?;

    let mtime = metadata
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    let key = cache_key(
        &request.path,
        mtime,
        metadata.len(),
        request.target,
        request.shape.is_whole(),
    );

    if let Some(hit) = cache.get(&key) {
        return Ok(hit);
    }

    let bytes = generate(&request.path, request.target, request.shape)?;

    /* Que no se pueda guardar no invalida la miniatura: se sirve igual y
     * se regenerará la próxima vez. Un disco lleno hace la galería lenta,
     * no rota. */
    let _ = cache.put(&key, &bytes);

    Ok(bytes)
}

/// El nivel que toca según lo que sea el archivo.
///
/// Una foto se decodifica (nivel 4). Un vídeo no: el crate `image` no
/// abre un MP4 y ffmpeg está descartado en `PLAN.md` §8. Para un vídeo
/// hay dos intentos, en este orden y por este motivo:
///
///   1. **el `.THM` hermano** — lo escribió la cámara, es un JPEG y no
///      hay que decodificar nada. Instantáneo y exacto.
///   2. **la miniatura del Shell** — la que enseña el Explorador. Cuesta
///      más (decodifica un fotograma de verdad, a veces con código de
///      terceros) pero cubre justo lo que el `.THM` no: los MP4 modernos,
///      que no traen hermano.
///
/// Si fallan los dos, no hay miniatura. Sale por el 404 de siempre, así
/// que el frontend lo ve igual que cualquier otro fallo y pasa al
/// siguiente nivel de SU cascada —el fotograma en un `<video>`— por su
/// cuenta.
fn generate(path: &std::path::Path, target: u32, shape: Shape) -> Result<Vec<u8>, CvError> {
    if crate::media::formats::can_decode(path) {
        return thumbnail::generate(path, target, shape);
    }

    if let Some(sidecar) = thumbnail::sidecar_for(path) {
        return thumbnail::generate_from_sidecar(&sidecar, target, shape);
    }

    /* Y si no hay hermano, se le pregunta a Windows.
     *
     * Este nivel no estaba en `PLAN.md` §8 y lo puso el aparato de
     * verdad: la sonda del visor demostró que WebView2 abre estos `.MP4`,
     * los reproduce **con sonido** y deja `videoWidth` a cero — no sabe
     * decodificar la pista de imagen. Windows sí, y es la miniatura que
     * ya enseña el Explorador. Ver `shell_thumb`. */
    let image = shell_thumb::grab(path)?;
    thumbnail::generate_from_image(&image, path, target, shape)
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
