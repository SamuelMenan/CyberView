//! Lo que se hace con un archivo suelto desde el menú: copiarlo, enseñarlo en
//! el Explorador, abrirlo con otro programa o sacarle un fotograma.
//!
//! Nada de esto escribe en el origen.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

use crate::error::{CvError, CvResult};
use crate::library::file;
use crate::media::formats::{self, MediaKind};
use crate::media::histogram::{self, Histogram};
use crate::media::source::{self, Turn};
use crate::media::thumbnail::encode_jpeg;
use crate::media::wic::Detail;
use crate::media::{photo, transcode};
use crate::window::clipboard;

const SNAPSHOT_QUALITY: u8 = 95;

/// Bastante para contar luces, y sale del JPEG reducido.
const HISTOGRAM_SIDE: u32 = 400;

/// Solo fotos y vídeos que existan: la ruta viene de la página.
fn media(path: &Path) -> CvResult<MediaKind> {
    let kind = formats::kind_for_path(path);
    if !kind.is_supported() {
        return Err(CvError::UnsupportedFormat { path: path.to_path_buf() });
    }
    let metadata = std::fs::metadata(path).map_err(|e| CvError::from_io(path, &e))?;
    if !metadata.is_file() {
        return Err(CvError::Unreadable { path: path.to_path_buf(), detail: None });
    }
    Ok(kind)
}

pub fn copy(paths: &[PathBuf]) -> CvResult<()> {
    let mut picture = None;
    for path in paths {
        let kind = media(path)?;
        if paths.len() == 1 && kind == MediaKind::Image {
            let bytes = source::read_all(path, Turn::Original).map_err(|e| CvError::from_io(path, &e))?;
            /* Dañada, se copia igual como archivo. */
            picture = photo::decode(&bytes, path, Detail::Full).ok().map(|image| image.into_rgb8());
        }
    }
    clipboard::put(paths, picture.as_ref())
}

pub fn show_in_folder(app: &AppHandle, path: &Path) -> CvResult<()> {
    if !path.exists() {
        return Err(CvError::NotFound { path: path.to_path_buf(), detail: None });
    }
    app.opener()
        .reveal_item_in_dir(path)
        .map_err(|e| CvError::Unexpected { detail: Some(e.to_string()) })
}

pub fn open_externally(app: &AppHandle, path: &Path) -> CvResult<()> {
    media(path)?;
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|e| CvError::Unexpected { detail: Some(e.to_string()) })
}

/// La ventana de propiedades del Explorador.
#[cfg(windows)]
pub fn show_properties(app: &AppHandle, path: &Path) -> CvResult<()> {
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::UI::Shell::{SHObjectProperties, SHOP_FILEPATH};

    media(path)?;
    let path = HSTRING::from(path.as_os_str());
    /* En el hilo de la ventana: el diálogo vive mientras alguien atienda
     * mensajes, y un hilo suelto se acaba en cuanto vuelve la llamada. */
    app.run_on_main_thread(move || {
        // SAFETY: la cadena vive hasta el final de la llamada.
        let _ = unsafe { SHObjectProperties(None, SHOP_FILEPATH, &path, PCWSTR::null()) };
    })
    .map_err(|e| CvError::Unexpected { detail: Some(e.to_string()) })
}

#[cfg(not(windows))]
pub fn show_properties(_app: &AppHandle, path: &Path) -> CvResult<()> {
    Err(CvError::UnsupportedFormat { path: path.to_path_buf() })
}

/// Las lleva el ratón hasta otro programa. No vuelve hasta que se sueltan.
#[cfg(windows)]
pub fn drag_out(window: &tauri::WebviewWindow, paths: Vec<PathBuf>) -> CvResult<()> {
    for path in &paths {
        media(path)?;
    }
    let (send, receive) = std::sync::mpsc::channel();
    let owner = window.clone();
    window
        .run_on_main_thread(move || {
            let done = owner
                .hwnd()
                .map_err(|e| CvError::Unexpected { detail: Some(e.to_string()) })
                .and_then(|hwnd| crate::window::drag::copy_out(windows::Win32::Foundation::HWND(hwnd.0), &paths));
            let _ = send.send(done);
        })
        .map_err(|e| CvError::Unexpected { detail: Some(e.to_string()) })?;
    receive.recv().unwrap_or(Ok(()))
}

#[cfg(not(windows))]
pub fn drag_out(_window: &tauri::WebviewWindow, _paths: Vec<PathBuf>) -> CvResult<()> {
    Ok(())
}

/// Guarda en Imágenes lo que se ve en el segundo `at`. Devuelve dónde.
pub fn snapshot(app: &AppHandle, path: &Path, at: f64) -> CvResult<PathBuf> {
    if media(path)? != MediaKind::Video {
        return Err(CvError::UnsupportedFormat { path: path.to_path_buf() });
    }
    let folder = app
        .path()
        .picture_dir()
        .map(|pictures| pictures.join("CyberView").join("Snapshots"))
        .map_err(|e| CvError::Unexpected { detail: Some(e.to_string()) })?;
    let frame = transcode::frame_at(path, at)?;
    let jpeg = encode_jpeg(&image::DynamicImage::ImageRgb8(frame), path, SNAPSHOT_QUALITY)?;
    let name = path.file_stem().map(|stem| stem.to_string_lossy()).unwrap_or_default();
    let seconds = at.max(0.0);
    let stem = format!("{name} {:02}m{:05.2}s", (seconds / 60.0) as u32, seconds % 60.0);
    file::create(&folder, &stem, "jpg", &jpeg)
}

pub fn read_histogram(path: &Path) -> CvResult<Histogram> {
    if media(path)? != MediaKind::Image {
        return Err(CvError::UnsupportedFormat { path: path.to_path_buf() });
    }
    let bytes = source::read_all(path, Turn::Thumb).map_err(|e| CvError::from_io(path, &e))?;
    let image = photo::decode(&bytes, path, Detail::AtLeast { target: HISTOGRAM_SIDE, shorter_side: false })?;
    Ok(histogram::of(&image.into_rgb8()))
}

/// Lo que se le pasó al arrancar: «Abrir con» o archivos soltados sobre el icono.
pub fn launch_paths() -> Vec<PathBuf> {
    std::env::args_os().skip(1).map(PathBuf::from).filter(|path| path.is_absolute() && path.exists()).collect()
}
