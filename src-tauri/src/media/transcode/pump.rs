//! El bucle que lleva las muestras del lector al escritor.

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

use windows::Win32::Media::MediaFoundation::*;

use super::types::failed_at;
use crate::error::{CvError, CvResult};

/// Cada cuánto se informa del avance, en fotogramas leídos.
///
/// Mismo criterio que el escaneo: un evento por muestra serían miles por
/// segundo cruzando el IPC para mover una barra que tiene 100 posiciones.
const PROGRESS_EVERY: u32 = 30;

const ANY: u32 = MF_SOURCE_READER_ANY_STREAM.0 as u32;

/// El bucle: leer una muestra, escribirla en la pista que toque.
#[allow(clippy::too_many_arguments)]
pub(super) fn pump(
    reader: &IMFSourceReader,
    writer: &IMFSinkWriter,
    video: (u32, u32),
    audio: Option<(u32, u32)>,
    duration: Option<i64>,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(f64),
    source: &Path,
) -> CvResult<()> {
    let mut seen: u32 = 0;
    // Las pistas que aún no han llegado a su final.
    let mut open: Vec<u32> = std::iter::once(video.0).chain(audio.map(|(from, _)| from)).collect();

    loop {
        if cancel.load(Ordering::Relaxed) {
            /* Cancelar no es un error: quien lo pidió ya sabe lo que
             * ha hecho, y el `.cvpart` se borra al soltar el destino.
             * Se sale sin `Finalize`, que es lo que deja el archivo
             * inservible a propósito. */
            return Err(CvError::Cancelled);
        }

        let mut stream = 0u32;
        let mut flags = 0u32;
        let mut timestamp = 0i64;
        let mut sample: Option<IMFSample> = None;

        // SAFETY: los cuatro punteros apuntan a variables locales que
        // viven más que la llamada.
        unsafe {
            reader.ReadSample(
                ANY,
                0,
                Some(&mut stream),
                Some(&mut flags),
                Some(&mut timestamp),
                Some(&mut sample),
            )
        }
        .map_err(|e| failed_at("bucle", source, e))?;

        /* El aviso de final es DE UNA PISTA, no del archivo. Parar en el
         * primero cortaba la imagen donde acababa el sonido.
         *
         * Que avise una pista ya cerrada significa que no queda nada que
         * leer: es lo que impide dar vueltas para siempre si el lector
         * nunca llega a cerrar la otra. */
        let ended = flags & MF_SOURCE_READERF_ENDOFSTREAM.0 as u32 != 0;
        let already_closed = ended && !open.contains(&stream);
        if ended {
            open.retain(|&s| s != stream);
        }
        let finished = open.is_empty() || already_closed;

        let Some(sample) = sample else {
            if finished {
                return Ok(());
            }
            /* Sin muestra y sin final: es un hueco del lector (un cambio
             * de formato, una pausa). Se sigue leyendo. */
            continue;
        };

        let target = if stream == video.0 {
            Some(video.1)
        } else {
            audio.and_then(|(from, to)| (stream == from).then_some(to))
        };

        if let Some(target) = target {
            // SAFETY: la muestra es del lector y el escritor la copia.
            unsafe { writer.WriteSample(target, &sample) }.map_err(|e| failed_at("bucle", source, e))?;
        }

        seen = seen.wrapping_add(1);
        if seen.is_multiple_of(PROGRESS_EVERY) {
            if let Some(total) = duration {
                on_progress((timestamp as f64 / total as f64).clamp(0.0, 1.0));
            }
        }

        if finished {
            return Ok(());
        }
    }
}
