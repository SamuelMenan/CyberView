//! El lector: abre el original, elige sus pistas y dice cuánto dura.

use std::path::Path;

use windows::core::HSTRING;
use windows::Win32::Media::MediaFoundation::*;
use windows::Win32::System::Variant::VT_UI8;

use super::types::failed_at;
use crate::error::CvResult;

const ALL: u32 = MF_SOURCE_READER_ALL_STREAMS.0 as u32;

/// Hasta dónde se busca una pista. Un archivo de cámara trae dos.
const MAX_STREAMS: u32 = 16;

/// Los índices REALES de la primera pista de imagen y de sonido.
///
/// # Por qué no valen las constantes `FIRST_VIDEO_STREAM`
///
/// Porque son dos cosas distintas con el mismo aspecto. Valen para
/// **configurar** —"ponme este tipo en la primera pista de vídeo"— y
/// no para **comparar**: `ReadSample` devuelve el índice de verdad
/// (0, 1, …), nunca el centinela, que es `0xFFFFFFFC`.
///
/// Confundirlos no da error: el bucle lee el archivo entero, no
/// reconoce ninguna muestra como suya, no escribe nada, y el fallo
/// aparece al final y en otro sitio —`Finalize` diciendo que el
/// receptor no procesó ninguna muestra—. Media hora de buscar dónde
/// se perdían las muestras que en realidad nunca se enviaron.
pub(super) fn find_streams(reader: &IMFSourceReader) -> (Option<u32>, Option<u32>) {
    let mut video = None;
    let mut audio = None;

    for index in 0..MAX_STREAMS {
        // SAFETY: al pasarse del número de pistas devuelve error, que
        // es la condición de parada.
        let Ok(native) = (unsafe { reader.GetNativeMediaType(index, 0) }) else {
            break;
        };
        // SAFETY: atributo de solo lectura.
        let Ok(kind) = (unsafe { native.GetGUID(&MF_MT_MAJOR_TYPE) }) else {
            continue;
        };

        if kind == MFMediaType_Video && video.is_none() {
            video = Some(index);
        } else if kind == MFMediaType_Audio && audio.is_none() {
            audio = Some(index);
        }
    }

    (video, audio)
}

/// El lector, **con procesamiento de vídeo activado**.
///
/// Esa bandera es la que permite pedir el fotograma ya convertido a
/// NV12 y al tamaño que queramos: el lector se encarga de meter el
/// descodificador del sistema y, si hace falta, el redimensionador.
/// Sin ella habría que montar a mano una cadena de MFT para hacer lo
/// mismo.
pub(super) fn open_reader(source: &Path) -> CvResult<IMFSourceReader> {
    let mut attributes: Option<IMFAttributes> = None;
    // SAFETY: se piden dos huecos y se rellenan justo después.
    unsafe { MFCreateAttributes(&mut attributes, 1) }.map_err(|e| failed_at("abrir", source, e))?;
    let attributes = attributes.ok_or_else(|| failed_at("abrir", source, "MFCreateAttributes"))?;

    /* **Una sola** de las dos banderas de procesamiento, nunca las
     * dos: ponerlas juntas es `E_INVALIDARG` y el lector ni se crea.
     * La avanzada es la que trae el procesador de vídeo completo, que
     * es quien sabe convertir de formato Y redimensionar. */
    // SAFETY: clave y valor fijos.
    unsafe {
        attributes
            .SetUINT32(&MF_SOURCE_READER_ENABLE_ADVANCED_VIDEO_PROCESSING, 1)
            .map_err(|e| failed_at("abrir", source, e))?;
    }

    // SAFETY: la ruta vive hasta el final de la llamada.
    let reader = unsafe {
        MFCreateSourceReaderFromURL(&HSTRING::from(source.as_os_str()), &attributes)
    }
    .map_err(|e| failed_at("abrir", source, e))?;

    Ok(reader)
}

/// Apaga todas las pistas y enciende las dos que interesan.
///
/// Apagar primero no es ceremonia: un MP4 puede traer pistas de datos
/// o de texto, y leerlas sería gastar tiempo en muestras que no se van
/// a escribir en ninguna parte.
pub(super) fn select(
    reader: &IMFSourceReader,
    video: u32,
    audio: Option<u32>,
    source: &Path,
) -> CvResult<()> {
    // SAFETY: índices ya validados por `find_streams`.
    unsafe {
        reader.SetStreamSelection(ALL, false).map_err(|e| failed_at("pistas", source, e))?;
        reader.SetStreamSelection(video, true).map_err(|e| failed_at("pistas", source, e))?;
        if let Some(audio) = audio {
            // Que el audio no se pueda seleccionar no rompe el vídeo.
            let _ = reader.SetStreamSelection(audio, true);
        }
    }
    Ok(())
}

/// La duración en unidades de 100 ns, o `None` si el archivo no la
/// declara. Solo se usa para el progreso: sin ella la barra va sin
/// fracción, como el escaneo.
pub(super) fn duration_of(reader: &IMFSourceReader) -> Option<i64> {
    // SAFETY: atributo de solo lectura de la presentación.
    let value = unsafe {
        reader.GetPresentationAttribute(
            MF_SOURCE_READER_MEDIASOURCE.0 as u32,
            &MF_PD_DURATION,
        )
    }
    .ok()?;

    /* El descriptor guarda la duración como UINT64 dentro del
     * PROPVARIANT. Se lee del campo directamente porque el ayudante
     * de la cabecera (`PropVariantToUInt64`) vive en propsys y traer
     * ese módulo entero por un `u64` no compensa. Si el tipo no fuera
     * el esperado, `uhVal` daría basura — por eso se comprueba `vt`.
     *
     * SAFETY: unión etiquetada; solo se lee el brazo que `vt` declara. */
    let ticks = unsafe {
        if value.Anonymous.Anonymous.vt != VT_UI8 {
            return None;
        }
        value.Anonymous.Anonymous.Anonymous.uhVal
    };

    (ticks > 0).then_some(ticks as i64)
}
