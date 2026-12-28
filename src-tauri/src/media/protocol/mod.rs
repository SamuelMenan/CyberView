//! Los dos esquemas por los que la página pide archivos.
//!
//! Miniaturas por `cvthumb://`, originales por `cvmedia://`. Lo común es
//! leer la URL y **negarse a servir lo que no sea una foto o un vídeo**: la
//! ruta llega desde la página, y ese filtro está solo aquí.

pub mod originals;
pub mod thumbs;

use std::path::PathBuf;

use crate::media::formats;

/// Lo que sigue a la autoridad, sea cual sea la forma.
///
/// Hay dos, y no por gusto: **en Windows WebView2 no atiende esquemas
/// propios**, así que Tauri los sirve por `http://<esquema>.localhost/…`.
/// En el resto llega como `<esquema>://localhost/…`. Aceptar las dos evita
/// que el handler dependa de en qué sistema corre.
fn after_authority<'a>(uri: &'a str, scheme: &str) -> Option<&'a str> {
    let web = uri.strip_prefix("http://").or_else(|| uri.strip_prefix("https://"));
    if let Some(rest) = web {
        return rest.strip_prefix(scheme)?.strip_prefix(".localhost/");
    }

    // El host no se usa, pero tiene que estar y no puede ir vacío: si no,
    // habría dos maneras de escribir la misma URL.
    let (host, rest) = uri.strip_prefix(scheme)?.strip_prefix("://")?.split_once('/')?;
    (!host.is_empty()).then_some(rest)
}

/// La ruta percent-encoded, si es de un formato soportado.
///
/// Es lo que convierte esto en un lector de medios y no de archivos: no
/// puede leer un `.env`, ni un `.exe`, ni un documento.
fn media_path(encoded: &str) -> Option<PathBuf> {
    let decoded = urlencoding::decode(encoded).ok()?;
    let path = PathBuf::from(decoded.as_ref());
    formats::is_supported(&path).then_some(path)
}
