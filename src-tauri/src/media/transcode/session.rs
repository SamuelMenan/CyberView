//! Dirige la conversión: plataforma, un intento con sonido y otro mudo.
//!
//! Ni un `unwrap` en todo el módulo: un vídeo raro falla con su error, y no
//! con un pánico.

use std::path::Path;
use std::sync::atomic::AtomicBool;

use windows::Win32::Media::MediaFoundation::*;

use super::audio::setup_audio;
use super::pump::pump;
use super::reader::{duration_of, find_streams, open_reader, select};
use super::types::failed_at;
use super::video::setup_video;
use super::writer::create_writer;
use crate::error::CvResult;
use crate::media::com::ComGuard;

/// `MFStartup` y `MFShutdown` van en pareja. Con un `Drop`, los cuatro
/// `?` que hay por medio no pueden dejarse la segunda mitad.
pub(super) struct MediaFoundation;

impl MediaFoundation {
    pub(super) fn start(path: &Path) -> CvResult<Self> {
        // SAFETY: arranque de la plataforma; sin sockets, que no hace
        // falta red para leer un archivo.
        unsafe { MFStartup(MF_VERSION, MFSTARTUP_NOSOCKET) }
            .map_err(|e| failed_at("arranque", path, e))?;
        Ok(Self)
    }
}

impl Drop for MediaFoundation {
    fn drop(&mut self) {
        // SAFETY: emparejado con el `MFStartup` de arriba.
        let _ = unsafe { MFShutdown() };
    }
}

pub(super) fn to_playable(
    source: &Path,
    dest: &Path,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(f64),
) -> CvResult<()> {
    let _com = ComGuard::enter();
    let _mf = MediaFoundation::start(source)?;

    let reader = open_reader(source)?;
    let (video_stream, audio_stream) = find_streams(&reader);
    let video_stream =
        video_stream.ok_or_else(|| failed_at("pistas", source, "el archivo no trae pista de imagen"))?;

    select(&reader, video_stream, audio_stream, source)?;
    let duration = duration_of(&reader);

    /* Dos intentos, y el segundo es mudo.
     *
     * El primer fallo real contra una cámara de verdad fue
     * `MF_E_ATTRIBUTENOTFOUND` al arrancar el escritor: una de las dos
     * pistas no traía algún atributo que el codificador da por
     * supuesto. El de vídeo ya se completa a mano (ver `sanitize_*`),
     * pero el audio de un archivo raro puede seguir teniendo algo que
     * el codificador AAC no acepte.
     *
     * Antes que rendirse, se reintenta **sin audio**: un vídeo que se
     * ve y no suena es infinitamente mejor que uno que ni se ve ni
     * suena. Solo se reintenta si no se había empezado a escribir; si
     * el fallo llegó a mitad del bucle, repetir sería leer dos veces
     * un archivo que ya está posicionado. */
    let mut started = false;
    let first = convert(
        &reader, dest, video_stream, audio_stream, duration, cancel, on_progress, source,
        &mut started,
    );

    match first {
        Ok(()) => Ok(()),
        Err(error) if !started && audio_stream.is_some() => {
            let mut again = false;
            convert(
                &reader, dest, video_stream, None, duration, cancel, on_progress, source,
                &mut again,
            )
            /* Si el mudo tampoco sale, se informa del fallo ORIGINAL:
             * es el que describe el archivo, no la consecuencia de
             * haberle quitado una pista. */
            .map_err(|_| error)
        }
        Err(error) => Err(error),
    }
}

/// Un intento completo: escritor, pistas, bucle y cierre.
#[allow(clippy::too_many_arguments)]
fn convert(
    reader: &IMFSourceReader,
    dest: &Path,
    video_stream: u32,
    audio_stream: Option<u32>,
    duration: Option<i64>,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(f64),
    source: &Path,
    started: &mut bool,
) -> CvResult<()> {
    let writer = create_writer(dest)?;

    /* Los índices del lector y los del escritor NO coinciden, y
     * confundirlos es escribir el audio en la pista de imagen. Cada
     * pareja viaja junta desde donde se crea. */
    let video = setup_video(reader, &writer, video_stream, duration.map(|ticks| ticks as f64 / 1e7), source)?;
    let audio = audio_stream
        .and_then(|stream| setup_audio(reader, &writer, stream, source).ok());

    // SAFETY: aquí el escritor instancia los codificadores de verdad.
    unsafe { writer.BeginWriting() }.map_err(|e| failed_at("escritor-arrancar", dest, e))?;
    *started = true;

    pump(reader, &writer, video, audio, duration, cancel, on_progress, source)?;

    // SAFETY: cierra el contenedor y escribe el índice del MP4. Sin
    // esto queda un archivo que ningún reproductor abre.
    unsafe { writer.Finalize() }.map_err(|e| failed_at("cierre", dest, e))?;
    Ok(())
}
