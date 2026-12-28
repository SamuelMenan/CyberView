//! El escritor: un MP4 codificado por software.

use std::path::Path;

use windows::core::HSTRING;
use windows::Win32::Media::MediaFoundation::*;

use super::types::failed_at;
use crate::error::CvResult;

pub(super) fn create_writer(dest: &Path) -> CvResult<IMFSinkWriter> {
    let mut attributes: Option<IMFAttributes> = None;
    // SAFETY: un hueco, que se rellena justo después.
    unsafe { MFCreateAttributes(&mut attributes, 3) }.map_err(|e| failed_at("escritor-crear", dest, e))?;
    let attributes = attributes.ok_or_else(|| failed_at("escritor-crear", dest, "MFCreateAttributes"))?;

    // SAFETY: claves y valores fijos.
    unsafe {
        /* Sin esto, el escritor exige que la entrada ya sea del formato
         * de salida y falla en cuanto le llega NV12 crudo: es la
         * bandera que le dice "mete tú el codificador". */
        attributes
            .SetUINT32(&MF_SINK_WRITER_DISABLE_THROTTLING, 1)
            .map_err(|e| failed_at("escritor-crear", dest, e))?;

        /* **El contenedor se dice a mano.**
         *
         * `MFCreateSinkWriterFromURL` elige el contenedor mirando la
         * EXTENSIÓN del destino, y el destino aquí es un `.cvpart` —la
         * escritura atómica del proyecto: primero parcial, luego
         * `rename`—. Media Foundation no conoce esa extensión, así que
         * no encontraba a quién pedirle un MP4 y `BeginWriting` moría
         * con `MF_E_ATTRIBUTENOTFOUND` (`0xC00D36D5`).
         *
         * Y no lo veía ninguna prueba: todas escribían en `copia.mp4`,
         * con su extensión de verdad. La aplicación era el único sitio
         * donde el destino era un `.cvpart`. Ahora hay una prueba que
         * convierte a `.cvpart` a propósito. */
        attributes
            .SetGUID(&MF_TRANSCODE_CONTAINERTYPE, &MFTranscodeContainerType_MPEG4)
            .map_err(|e| failed_at("escritor-crear", dest, e))?;

        /* **El codificador, por software y a propósito.**
         *
         * Con los MFT por hardware activados, esto fallaba a veces sí y
         * a veces no: el mismo archivo, el mismo código, y unas veces
         * `BeginWriting` daba `MF_E_ATTRIBUTENOTFOUND` y otras salía
         * perfecto. Los codificadores del driver exigen cosas que el de
         * software no —un dispositivo D3D, atributos propios— y cuál se
         * elige depende de qué más esté usando la GPU en ese momento.
         *
         * Una conversión que funciona según lo que haga la tarjeta
         * gráfica no funciona. Un clip de medio minuto a 720p se
         * codifica por software en unos segundos, y eso es lo que se
         * paga por que salga siempre igual. */
        attributes
            .SetUINT32(&MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, 0)
            .map_err(|e| failed_at("escritor-crear", dest, e))?;
    }

    // SAFETY: la ruta vive hasta el final de la llamada.
    unsafe { MFCreateSinkWriterFromURL(&HSTRING::from(dest.as_os_str()), None, &attributes) }
        .map_err(|e| failed_at("escritor-crear", dest, e))
}
