//! La pista de sonido: PCM a la entrada, AAC a la salida.

use std::path::Path;

use windows::Win32::Media::MediaFoundation::*;

use super::types::*;
use crate::error::{CvError, CvResult};

/// Las dos frecuencias que acepta el codificador AAC de Windows.
///
/// No es una preferencia: fuera de estas dos no codifica, y por eso
/// hay que remuestrear lo que graban las compactas de los 2000 —la
/// tarjeta de referencia va a 24 kHz.
const AAC_RATES: [u32; 2] = [44_100, 48_000];

/// A qué frecuencia pedirle el PCM al lector.
///
/// La del archivo cuando el AAC la acepta —convertir de 48 a 48 no es
/// convertir, y cada remuestreo cuesta calidad— y 48 kHz cuando no.
pub(super) fn aac_rate_for(native: u32) -> u32 {
    if AAC_RATES.contains(&native) {
        native
    } else {
        48_000
    }
}

/// La pista de audio, si la hay. Que falte no rompe nada: un vídeo
/// mudo se ve igual.
///
/// # La ardilla
///
/// Aquí estaba el fallo del audio acelerado, y conviene que quede
/// escrito porque la forma de medirlo también estaba mal.
///
/// El tipo de salida AAC se fijaba a **48 kHz y 2 canales** pasara lo
/// que pasara, mientras que el de entrada era el que el lector
/// entregase. Con la tarjeta de referencia —**24 kHz mono**— el
/// lector seguía entregando 24 kHz mono, así que los mismos bytes se
/// reetiquetaban: cada dos muestras mono pasaban por una trama
/// estéreo, y esas tramas se reproducían a 48.000 en vez de a 24.000.
/// Dos por dos: la copia sonaba **cuatro veces más rápida**.
///
/// Y no se veía comparando duraciones, que es lo que se hizo la
/// primera vez y dio «las conversiones salen bien»: la duración del
/// contenedor la escribe el escritor a partir de las MARCAS DE TIEMPO
/// de las muestras, que son correctas. Lo que mentía era el contenido.
/// Medido al decodificar, el original daba 5,973 s y la copia 1,493 s.
///
/// Dos cosas lo impiden ahora, y hacen falta las dos:
///
/// 1. El PCM que se le pide al lector va **completo** —con alineado y
///    bytes por segundo—. Sin esos dos atributos el tipo está a
///    medias, `SetCurrentMediaType` lo acepta igual y el lector no
///    llega a montar el remuestreador.
/// 2. La salida se **calca de la entrada** en vez de escribirse
///    aparte. Mientras los dos números se escriban en dos sitios,
///    pueden discrepar; copiándolos, no.
pub(super) fn setup_audio(
    reader: &IMFSourceReader,
    writer: &IMFSinkWriter,
    stream: u32,
    source: &Path,
) -> CvResult<(u32, u32)> {
    /* Qué trae el archivo, antes de pedir nada: de ahí sale a qué hay
     * que convertir. */
    // SAFETY: el primer tipo nativo de la pista de audio.
    let native = unsafe { reader.GetNativeMediaType(stream, 0) }
        .map_err(|e| failed_at("tipo-audio", source, e))?;
    // SAFETY: lecturas de atributos; si faltan se supone lo corriente.
    let (native_rate, native_channels) = unsafe {
        (
            native.GetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND).unwrap_or(48_000),
            native.GetUINT32(&MF_MT_AUDIO_NUM_CHANNELS).unwrap_or(2),
        )
    };

    let want_rate = aac_rate_for(native_rate);
    /* Mono se queda mono. El AAC lo acepta, y duplicar el canal solo
     * dobla los bytes sin añadir nada que oír. */
    let want_channels = native_channels.clamp(1, 2);
    let want_block = want_channels * 2; // 16 bits = 2 bytes por muestra

    /* PCM de 16 bits: es lo único que come el codificador AAC de
     * Windows. Va COMPLETO —alineado y bytes por segundo incluidos—
     * porque un tipo PCM a medias se acepta sin montar el
     * remuestreador, y entonces el lector sigue entregando lo nativo. */
    let pcm = media_type(&[(&MF_MT_MAJOR_TYPE, Guid(MFMediaType_Audio)), (&MF_MT_SUBTYPE, Guid(MFAudioFormat_PCM))], source)?;
    // SAFETY: atributos por valor.
    unsafe {
        pcm.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16).map_err(|e| failed_at("tipo-audio", source, e))?;
        pcm.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, want_rate).map_err(|e| failed_at("tipo-audio", source, e))?;
        pcm.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, want_channels).map_err(|e| failed_at("tipo-audio", source, e))?;
        pcm.SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, want_block).map_err(|e| failed_at("tipo-audio", source, e))?;
        pcm.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, want_rate * want_block)
            .map_err(|e| failed_at("tipo-audio", source, e))?;
        pcm.SetUINT32(&MF_MT_ALL_SAMPLES_INDEPENDENT, 1).map_err(|e| failed_at("tipo-audio", source, e))?;
    }
    // SAFETY: si no hay pista de audio, esto falla y se propaga.
    unsafe { reader.SetCurrentMediaType(stream, None, &pcm) }.map_err(|e| failed_at("tipo-audio", source, e))?;

    // SAFETY: lo que va a entregar de verdad.
    let raw = unsafe { reader.GetCurrentMediaType(stream) }.map_err(|e| failed_at("tipo-audio", source, e))?;
    let input = sanitize_audio(&raw, source)?;

    /* Lo ENTREGADO, que no tiene por qué ser lo pedido. */
    // SAFETY: lecturas de atributos que `sanitize_audio` deja puestos.
    let (rate, channels) = unsafe {
        (
            input.GetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND).unwrap_or(want_rate),
            input.GetUINT32(&MF_MT_AUDIO_NUM_CHANNELS).unwrap_or(want_channels),
        )
    };

    /* El lector no ha remuestreado a algo que el AAC sepa codificar.
     * Entonces no hay conversión honesta posible, y la salida es
     * quedarse sin sonido: quien llama convierte esto en un vídeo
     * mudo. Un vídeo mudo se nota y se entiende; uno que suena a
     * ardilla parece que el archivo estaba roto. */
    if !AAC_RATES.contains(&rate) {
        return Err(CvError::UnsupportedFormat { path: source.to_path_buf() });
    }

    let aac = media_type(&[(&MF_MT_MAJOR_TYPE, Guid(MFMediaType_Audio)), (&MF_MT_SUBTYPE, Guid(MFAudioFormat_AAC))], source)?;
    // SAFETY: atributos por valor. 16.000 bytes/s son 128 kbps.
    unsafe {
        aac.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16).map_err(|e| failed_at("tipo-audio", source, e))?;
        /* Calcados de la entrada, no escritos aparte: ver la cabecera. */
        aac.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, rate).map_err(|e| failed_at("tipo-audio", source, e))?;
        aac.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, channels).map_err(|e| failed_at("tipo-audio", source, e))?;
        aac.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 16_000)
            .map_err(|e| failed_at("tipo-audio", source, e))?;
        /* En AAC la trama es de tamaño variable, así que el alineado
         * es 1. Parece un detalle y es de los que faltan cuando el
         * escritor se queja de un atributo sin decir cuál. */
        aac.SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, 1)
            .map_err(|e| failed_at("tipo-audio", source, e))?;
    }

    // SAFETY: como en la pista de vídeo.
    let index = unsafe { writer.AddStream(&aac) }.map_err(|e| failed_at("tipo-audio", source, e))?;
    // SAFETY: idem.
    unsafe { writer.SetInputMediaType(index, &input, None) }.map_err(|e| failed_at("tipo-audio", source, e))?;

    Ok((stream, index))
}

fn sanitize_audio(raw: &IMFMediaType, path: &Path) -> CvResult<IMFMediaType> {
    let input = clone_type(raw, path)?;

    // SAFETY: lecturas de atributos; si faltan, se ponen los de PCM
    // que se le pidió al lector.
    let channels = unsafe { input.GetUINT32(&MF_MT_AUDIO_NUM_CHANNELS) }.unwrap_or(2);
    let bits = unsafe { input.GetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE) }.unwrap_or(16);
    let rate = unsafe { input.GetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND) }.unwrap_or(48_000);

    ensure_u32(&input, &MF_MT_AUDIO_NUM_CHANNELS, channels);
    ensure_u32(&input, &MF_MT_AUDIO_BITS_PER_SAMPLE, bits);
    ensure_u32(&input, &MF_MT_AUDIO_SAMPLES_PER_SECOND, rate);

    /* Los dos que más se olvidan, y son aritmética pura: una muestra
     * ocupa canales × bytes, y en un segundo caben `rate` de ellas. */
    let block = channels * bits / 8;
    ensure_u32(&input, &MF_MT_AUDIO_BLOCK_ALIGNMENT, block);
    ensure_u32(&input, &MF_MT_AUDIO_AVG_BYTES_PER_SECOND, rate * block);

    Ok(input)
}
