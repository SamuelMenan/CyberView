//! Una copia del vídeo que WebView2 sí sepa reproducir.
//!
//! # Por qué existe
//!
//! Porque los `.MP4` de estas cámaras se abren, suenan y **no se ven**. La
//! sonda del visor (`Ctrl+Shift+M`) lo dejó sin ambigüedad: archivo
//! entero cargado, `HAVE_ENOUGH_DATA`, ningún error, `videoWidth: 0`.
//! WebView2 entiende el contenedor y el audio y no sabe decodificar la
//! pista de imagen — es el riesgo nº 1 de `PLAN.md`, que ya lo preveía
//! para las cámaras de los 2000.
//!
//! Lo que hizo posible ir más allá de la mitigación que ese riesgo
//! decidió es un dato que entonces no se tenía: **Windows sí decodifica
//! estos archivos**. La prueba estaba delante — la miniatura del Shell
//! existe (`media/shell_thumb.rs`), y la pinta un descodificador del
//! sistema que WebView2 no lleva. Si Windows puede decodificarlo, Windows
//! puede convertirlo.
//!
//! Así que aquí no se decodifica nada a mano: se le pide a Media
//! Foundation que lea con sus descodificadores y escriba con su
//! codificador H.264. El resultado va a la caché y el visor lo reproduce
//! por el `cvmedia://` de siempre, con su barra de búsqueda y su volumen,
//! porque es un `<video>` corriente con un MP4 corriente.
//!
//! # Por qué lector/escritor y no una sesión de medios
//!
//! `IMFMediaSession` es la API "de reproductor": asíncrona, con topología
//! y bomba de mensajes. `IMFSourceReader` + `IMFSinkWriter` es un bucle
//! `while` que lee muestras y las escribe, y eso encaja en el
//! `spawn_blocking` donde ya vive todo el trabajo pesado del programa.
//!
//! # Lo que NO hace
//!
//! No toca el original. Lee de él y escribe **solo** en la ruta que le da
//! la caché, que sale de `%LOCALAPPDATA%` y de un hash. La invariante de
//! la tarjeta no se roza.
//!
//! Y no trae ffmpeg, que `PLAN.md` §8 descartó por +80 MB de instalador.
//! Esto no añade ni un byte: el crate `windows` ya estaba para recortar la
//! ventana, y aquí solo se habilita otro módulo suyo.

use std::path::Path;
use std::sync::atomic::AtomicBool;

use crate::error::{CvError, CvResult};

/// El lado largo de la copia, como mucho.
///
/// Estas cámaras graban 720p o menos, así que en la práctica no recorta
/// nada; está para que un archivo grande de otra procedencia no ponga a
/// codificar 4K en el hilo de fondo. **Nunca amplía**: si el original es
/// más pequeño, se queda como está.
const MAX_LONG_SIDE: u32 = 1280;

/// Cada cuánto se informa del avance, en fotogramas leídos.
///
/// Mismo criterio que el escaneo: un evento por muestra serían miles por
/// segundo cruzando el IPC para mover una barra que tiene 100 posiciones.
const PROGRESS_EVERY: u32 = 30;

#[cfg(windows)]
pub fn to_playable(
    source: &Path,
    dest: &Path,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(f64),
) -> CvResult<()> {
    windows_impl::to_playable(source, dest, cancel, on_progress)
}

/// Fuera de Windows no hay Media Foundation. El programa es de Windows
/// (`CLAUDE.md`), pero el código compila en otros sitios y quien llama
/// tiene que poder caerse al camino de siempre.
#[cfg(not(windows))]
pub fn to_playable(
    source: &Path,
    _dest: &Path,
    _cancel: &AtomicBool,
    _on_progress: &mut dyn FnMut(f64),
) -> CvResult<()> {
    Err(CvError::UnsupportedFormat { path: source.to_path_buf() })
}

#[cfg(windows)]
mod windows_impl {
    use super::{AtomicBool, CvError, CvResult, Path, MAX_LONG_SIDE, PROGRESS_EVERY};

    use std::sync::atomic::Ordering;

    use windows::core::HSTRING;
    use windows::Win32::Media::MediaFoundation::*;
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
    use windows::Win32::System::Variant::VT_UI8;

    /// Ni un `unwrap` en todo el módulo. El perfil de release lleva
    /// `panic = "abort"`: aquí un `unwrap` no sería un vídeo que falla,
    /// sería el programa cerrándose mientras alguien mira una foto.
    /// El error, **con el paso donde ocurrió**.
    ///
    /// La etiqueta no es cosmética. Esta tubería tiene seis sitios muy
    /// distintos donde romperse —abrir el archivo, enumerar las pistas,
    /// negociar el tipo de imagen, el de sonido, montar el codificador,
    /// el bucle y el cierre— y el HRESULT solo dice QUÉ pasó, nunca
    /// DÓNDE. Sin el paso, `0x80004005` es una moneda al aire entre
    /// "este códec no lo tiene el sistema" y "esta máquina no sabe
    /// codificar H.264", que llevan a sitios opuestos.
    ///
    /// Va en el `detail`, que es el campo que NO se le enseña al usuario
    /// (`CLAUDE.md`): viaja al log y al panel de diagnóstico.
    fn failed_at(step: &str, path: &Path, detail: impl ToString) -> CvError {
        CvError::Unreadable {
            path: path.to_path_buf(),
            detail: Some(format!("{step}: {}", detail.to_string())),
        }
    }

    /// COM, igual que en `shell_thumb.rs` y por el mismo motivo: los hilos
    /// de `spawn_blocking` se reutilizan, así que este puede venir ya
    /// inicializado en otro apartamento. Eso no es un fallo — se sigue, y
    /// no se cierra lo que no abrimos nosotros.
    struct ComGuard(bool);

    impl ComGuard {
        fn enter() -> Self {
            // SAFETY: inicialización de COM, sin punteros.
            let hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
            Self(hr.is_ok())
        }
    }

    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.0 {
                // SAFETY: solo se cierra lo que se abrió en este hilo.
                unsafe { CoUninitialize() };
            }
        }
    }

    /// `MFStartup` y `MFShutdown` van en pareja. Con un `Drop`, los cuatro
    /// `?` que hay por medio no pueden dejarse la segunda mitad.
    struct MediaFoundation;

    impl MediaFoundation {
        fn start(path: &Path) -> CvResult<Self> {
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

    const ALL: u32 = MF_SOURCE_READER_ALL_STREAMS.0 as u32;
    const ANY: u32 = MF_SOURCE_READER_ANY_STREAM.0 as u32;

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
    fn find_streams(reader: &IMFSourceReader) -> (Option<u32>, Option<u32>) {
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

    pub fn to_playable(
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
        let video = setup_video(reader, &writer, video_stream, source)?;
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

    /// El lector, **con procesamiento de vídeo activado**.
    ///
    /// Esa bandera es la que permite pedir el fotograma ya convertido a
    /// NV12 y al tamaño que queramos: el lector se encarga de meter el
    /// descodificador del sistema y, si hace falta, el redimensionador.
    /// Sin ella habría que montar a mano una cadena de MFT para hacer lo
    /// mismo.
    fn open_reader(source: &Path) -> CvResult<IMFSourceReader> {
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
    fn select(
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
    fn duration_of(reader: &IMFSourceReader) -> Option<i64> {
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

    fn create_writer(dest: &Path) -> CvResult<IMFSinkWriter> {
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

    /// Prepara la pista de imagen y devuelve `(índice en el lector,
    /// índice en el escritor)`.
    fn setup_video(
        reader: &IMFSourceReader,
        writer: &IMFSinkWriter,
        stream: u32,
        source: &Path,
    ) -> CvResult<(u32, u32)> {
        // SAFETY: el tipo nativo de la primera pista de vídeo.
        let native = unsafe { reader.GetNativeMediaType(stream, 0) }
            .map_err(|e| failed_at("tipo-video", source, e))?;

        let (width, height) = size_of(&native).ok_or_else(|| failed_at("tipo-video", source, "sin tamaño"))?;
        let (num, den) = frame_rate_of(&native);
        let (out_w, out_h) = fit(width, height);

        /* Lo que se le pide al lector: fotogramas ya decodificados y del
         * tamaño final. Si el redimensionado no se puede, se reintenta al
         * tamaño nativo antes de rendirse — más vale una copia grande que
         * ninguna. */
        let decoded = media_type(&[(&MF_MT_MAJOR_TYPE, Guid(MFMediaType_Video)), (&MF_MT_SUBTYPE, Guid(MFVideoFormat_NV12))], source)?;
        set_size(&decoded, out_w, out_h, source)?;

        // SAFETY: tipo construido arriba; el lector lo copia.
        let sized = unsafe { reader.SetCurrentMediaType(stream, None, &decoded) }.is_ok();
        if !sized {
            let plain = media_type(&[(&MF_MT_MAJOR_TYPE, Guid(MFMediaType_Video)), (&MF_MT_SUBTYPE, Guid(MFVideoFormat_NV12))], source)?;
            // SAFETY: igual que arriba, sin tamaño.
            unsafe { reader.SetCurrentMediaType(stream, None, &plain) }
                .map_err(|e| failed_at("tipo-video", source, e))?;
        }

        // SAFETY: lo que el lector va a entregar de verdad, que es lo que
        // hay que declararle al escritor como entrada.
        let raw = unsafe { reader.GetCurrentMediaType(stream) }.map_err(|e| failed_at("tipo-video", source, e))?;
        let (in_w, in_h) = size_of(&raw).unwrap_or((out_w, out_h));
        let input = sanitize_video(&raw, in_w, in_h, num, den, source)?;

        // La salida: H.264 al mismo tamaño que entra.
        let out = media_type(&[(&MF_MT_MAJOR_TYPE, Guid(MFMediaType_Video)), (&MF_MT_SUBTYPE, Guid(MFVideoFormat_H264))], source)?;
        set_size(&out, in_w, in_h, source)?;
        // SAFETY: atributos del tipo de salida, todos por valor.
        unsafe {
            out.SetUINT32(&MF_MT_AVG_BITRATE, bitrate_for(in_w, in_h))
                .map_err(|e| failed_at("tipo-video", source, e))?;
            out.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)
                .map_err(|e| failed_at("tipo-video", source, e))?;
        }
        set_pair(&out, &MF_MT_FRAME_RATE, num, den, source)?;
        set_pair(&out, &MF_MT_PIXEL_ASPECT_RATIO, 1, 1, source)?;

        // SAFETY: el escritor se queda con una referencia contada.
        let index = unsafe { writer.AddStream(&out) }.map_err(|e| failed_at("tipo-video", source, e))?;
        // SAFETY: y aquí se le dice qué le va a llegar.
        unsafe { writer.SetInputMediaType(index, &input, None) }.map_err(|e| failed_at("tipo-video", source, e))?;

        Ok((stream, index))
    }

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
    fn setup_audio(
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

    /// El bucle: leer una muestra, escribirla en la pista que toque.
    #[allow(clippy::too_many_arguments)]
    fn pump(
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

        loop {
            if cancel.load(Ordering::Relaxed) {
                /* Cancelar no es un error: quien lo pidió ya sabe lo que
                 * ha hecho, y el `.cvpart` se borra al soltar el destino.
                 * Se sale sin `Finalize`, que es lo que deja el archivo
                 * inservible a propósito. */
                return Err(CvError::Unexpected { detail: Some("cancelado".into()) });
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

            if flags & MF_SOURCE_READERF_ENDOFSTREAM.0 as u32 != 0 {
                return Ok(());
            }

            let Some(sample) = sample else {
                /* Sin muestra y sin fin de flujo: es un hueco del lector
                 * (un cambio de formato, una lag). Se sigue leyendo. */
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
        }
    }

    /* ── Completar los tipos de entrada ──────────────────────────────────
     *
     * # Por qué no se le pasa al escritor lo que devuelve el lector
     *
     * Porque le falta algo, y cuando falta el escritor no dice cuál:
     * `BeginWriting` responde `MF_E_ATTRIBUTENOTFOUND` (`0xC00D36D5`) y ahí
     * se acaba la conversación. Fue el primer fallo real contra un archivo
     * de cámara, y es un clásico de esta API: el tipo que entrega el lector
     * describe lo que ÉL va a producir, y el codificador H.264 exige unos
     * cuantos atributos más —cadencia, entrelazado, relación de aspecto—
     * que un MP4 antiguo puede no declarar en ninguna parte.
     *
     * Así que se copia el tipo entero y se rellenan los huecos. Solo los
     * huecos: lo que el lector sí declara manda, porque él sabe lo que va a
     * entregar y nosotros estamos adivinando. */

    /// Copia un tipo de medio para poder completarlo sin tocar el del
    /// lector, que es suyo y lo puede estar usando.
    fn clone_type(from: &IMFMediaType, path: &Path) -> CvResult<IMFMediaType> {
        // SAFETY: crea un tipo vacío y le vuelca todos los atributos.
        let copy = unsafe { MFCreateMediaType() }.map_err(|e| failed_at("tipo", path, e))?;
        unsafe { from.CopyAllItems(&copy) }.map_err(|e| failed_at("tipo", path, e))?;
        Ok(copy)
    }

    /// Pone el atributo **solo si no estaba**.
    fn ensure_pair(media: &IMFMediaType, key: *const windows::core::GUID, high: u32, low: u32) {
        if get_pair(media, key).is_none() {
            // SAFETY: clave constante, valor por valor.
            let _ = unsafe { media.SetUINT64(key, pack(high, low)) };
        }
    }

    fn ensure_u32(media: &IMFMediaType, key: *const windows::core::GUID, value: u32) {
        // SAFETY: si ya está, no se toca.
        if unsafe { media.GetUINT32(key) }.is_err() {
            let _ = unsafe { media.SetUINT32(key, value) };
        }
    }

    fn sanitize_video(
        raw: &IMFMediaType,
        width: u32,
        height: u32,
        num: u32,
        den: u32,
        path: &Path,
    ) -> CvResult<IMFMediaType> {
        let input = clone_type(raw, path)?;

        ensure_pair(&input, &MF_MT_FRAME_SIZE, width, height);
        ensure_pair(&input, &MF_MT_FRAME_RATE, num, den);
        ensure_pair(&input, &MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
        ensure_u32(&input, &MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32);
        /* Sin esto, algunos codificadores rechazan la entrada por no saber
         * si los fotogramas van sueltos o en secuencia. */
        ensure_u32(&input, &MF_MT_ALL_SAMPLES_INDEPENDENT, 1);
        /* NV12 guarda la luma seguida, así que el paso entre filas es el
         * ancho. Algunos codificadores lo exigen y no lo calculan. */
        ensure_u32(&input, &MF_MT_DEFAULT_STRIDE, width);

        Ok(input)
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

    /* ── Herramientas pequeñas ────────────────────────────────────────── */

    /// Un GUID envuelto, solo para poder escribir la tabla de `media_type`
    /// sin repetir tres líneas por atributo.
    struct Guid(windows::core::GUID);

    fn media_type(
        pairs: &[(&windows::core::GUID, Guid)],
        path: &Path,
    ) -> CvResult<IMFMediaType> {
        // SAFETY: crea un tipo vacío.
        let media = unsafe { MFCreateMediaType() }.map_err(|e| failed_at("tipo", path, e))?;
        for (key, value) in pairs {
            // SAFETY: claves y valores son constantes de la plataforma.
            unsafe { media.SetGUID(*key, &value.0) }.map_err(|e| failed_at("tipo", path, e))?;
        }
        Ok(media)
    }

    /* `MFSetAttributeSize`, `MFGetAttributeSize` y sus gemelos de ratio
     * son funciones **inline** de `mfapi.h`: no se exportan de ninguna
     * DLL, así que no existen en el crate y hay que escribirlas. No es
     * ninguna proeza — el formato está documentado y es el mismo para el
     * tamaño, la cadencia y la relación de aspecto: dos `u32`
     * empaquetados en un `u64`, el primero arriba. */
    fn pack(high: u32, low: u32) -> u64 {
        (u64::from(high) << 32) | u64::from(low)
    }

    fn unpack(value: u64) -> (u32, u32) {
        ((value >> 32) as u32, (value & 0xFFFF_FFFF) as u32)
    }

    fn set_pair(
        media: &IMFMediaType,
        key: *const windows::core::GUID,
        high: u32,
        low: u32,
        path: &Path,
    ) -> CvResult<()> {
        // SAFETY: clave constante y valor por valor.
        unsafe { media.SetUINT64(key, pack(high, low)) }.map_err(|e| failed_at("tipo", path, e))
    }

    fn get_pair(media: &IMFMediaType, key: *const windows::core::GUID) -> Option<(u32, u32)> {
        // SAFETY: clave constante; devuelve por valor o error.
        let packed = unsafe { media.GetUINT64(key) }.ok()?;
        Some(unpack(packed))
    }

    fn set_size(media: &IMFMediaType, width: u32, height: u32, path: &Path) -> CvResult<()> {
        set_pair(media, &MF_MT_FRAME_SIZE, width, height, path)
    }

    fn size_of(media: &IMFMediaType) -> Option<(u32, u32)> {
        let (width, height) = get_pair(media, &MF_MT_FRAME_SIZE)?;
        (width > 0 && height > 0).then_some((width, height))
    }

    /// La cadencia declarada, o 30/1 si el archivo no la dice. No se deja
    /// en cero: un MP4 sin cadencia en la salida no lo abre nadie.
    fn frame_rate_of(media: &IMFMediaType) -> (u32, u32) {
        match get_pair(media, &MF_MT_FRAME_RATE) {
            Some((num, den)) if num > 0 && den > 0 => (num, den),
            _ => (30, 1),
        }
    }

    /// El tamaño de salida: nunca amplía, y siempre par.
    ///
    /// Par porque NV12 guarda el color a la mitad de resolución en los dos
    /// ejes: con un lado impar, el codificador o falla o redondea por su
    /// cuenta y aparece una línea de basura en el borde.
    fn fit(width: u32, height: u32) -> (u32, u32) {
        let long = width.max(height);
        if long <= MAX_LONG_SIDE {
            return (even(width), even(height));
        }

        let scale = MAX_LONG_SIDE as f64 / long as f64;
        (
            even((width as f64 * scale).round() as u32),
            even((height as f64 * scale).round() as u32),
        )
    }

    fn even(value: u32) -> u32 {
        value.max(2) & !1
    }

    /// Un caudal razonable para el tamaño, acotado por los dos lados.
    ///
    /// No se copia el del original: puede venir de un códec mucho menos
    /// eficiente —que es justo el caso— y en H.264 sobraría la mitad.
    fn bitrate_for(width: u32, height: u32) -> u32 {
        let pixels = u64::from(width) * u64::from(height);
        let bits = pixels * 4; // ~0,13 bits por píxel a 30 fps
        bits.clamp(1_500_000, 8_000_000) as u32
    }
}

#[cfg(all(test, windows))]
mod tests {

    use super::*;

    use std::sync::atomic::Ordering;

    /// Una carpeta de usar y tirar, como en el resto del proyecto.
    struct TempRoot(std::path::PathBuf);

    impl TempRoot {
        fn new() -> Self {
            use std::sync::atomic::AtomicUsize;
            static N: AtomicUsize = AtomicUsize::new(0);
            let dir = std::env::temp_dir().join(format!(
                "cyberview-tc-{}-{}",
                std::process::id(),
                N.fetch_add(1, Ordering::Relaxed)
            ));
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
    }

    impl Drop for TempRoot {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// El viaje de ida y vuelta.
    ///
    /// No hay ningún vídeo de prueba en el repositorio, y no lo va a
    /// haber: meter un binario para probar esto sería meter un binario que
    /// nadie puede revisar. Lo que sí se puede es **fabricarlo con la
    /// misma máquina que se está probando** — el escritor de Media
    /// Foundation, pintando fotogramas a mano— y luego pasarlo por el
    /// conversor.
    ///
    /// Lo que fija esta prueba no es la calidad de la imagen: es que la
    /// tubería entera —COM, arranque de la plataforma, lector, escritor,
    /// tipos de medio, bucle de muestras y `Finalize`— funciona de punta a
    /// punta en esta máquina. Si algo de eso se rompe, aquí se ve sin
    /// tener que abrir la aplicación.
    #[test]
    fn convierte_un_video_de_verdad() {
        let root = TempRoot::new();
        let origen = root.0.join("origen.mp4");
        let destino = root.0.join("copia.mp4");

        make_test_video(&origen, 320, 240, 20);
        assert!(origen.is_file(), "el video de prueba no se creo");

        let cancel = AtomicBool::new(false);
        let mut avances: Vec<f64> = Vec::new();
        to_playable(&origen, &destino, &cancel, &mut |p| avances.push(p))
            .expect("la conversion tiene que salir");

        let bytes = std::fs::metadata(&destino).expect("hay copia").len();
        assert!(bytes > 0, "la copia esta vacia");

        /* Y la copia tiene que poder abrirse: un MP4 sin `Finalize` pesa
         * lo suyo y no lo abre nadie, así que el tamaño solo no prueba
         * nada. */
        let cancel2 = AtomicBool::new(false);
        let otra = root.0.join("otra.mp4");
        to_playable(&destino, &otra, &cancel2, &mut |_| {})
            .expect("la copia tiene que ser legible");
    }

    /// **Con sonido**, que es donde estaba el fallo de verdad.
    ///
    /// Las otras pruebas convertían un vídeo mudo, así que el escritor solo
    /// tenía que montar un codificador y nunca se pisaba el camino que
    /// falló contra una cámara real: `BeginWriting` devolviendo
    /// `MF_E_ATTRIBUTENOTFOUND` porque a un tipo de entrada le faltaba
    /// algún atributo que el codificador da por supuesto.
    ///
    /// Una prueba que no puede fallar no prueba nada. Esta sí toca las dos
    /// pistas, la negociación de las dos y el reparto de muestras entre
    /// ellas en el bucle.
    #[test]
    fn convierte_un_video_con_sonido() {
        let root = TempRoot::new();
        let origen = root.0.join("con-audio.mp4");
        let destino = root.0.join("copia.mp4");

        make_test_media_with_audio(&origen, 320, 240, 20);
        assert!(origen.is_file(), "el video de prueba no se creo");

        let cancel = AtomicBool::new(false);
        to_playable(&origen, &destino, &cancel, &mut |_| {})
            .expect("un video con sonido tiene que convertirse");

        let bytes = std::fs::metadata(&destino).expect("hay copia").len();
        assert!(bytes > 0, "la copia esta vacia");
    }

    /// El destino con la extensión **de la aplicación**, no la cómoda.
    ///
    /// Esta es la prueba que faltaba y que habría ahorrado una ronda
    /// entera. Todas las demás convertían a `copia.mp4`; la aplicación
    /// convierte a un `.cvpart`, porque escribe en parcial y renombra al
    /// terminar. Y `MFCreateSinkWriterFromURL` elige el contenedor por la
    /// extensión, así que el único camino que importaba era justo el que
    /// ninguna prueba recorría.
    ///
    /// La lección, que es vieja: una prueba que se pone cómoda con las
    /// entradas prueba otra cosa distinta de la que corre de verdad.
    #[test]
    fn convierte_a_un_parcial_como_hace_la_aplicacion() {
        let root = TempRoot::new();
        let origen = root.0.join("origen.mp4");
        let destino = root.0.join("a1b2c3.cvpart");

        make_test_media_with_audio(&origen, 320, 240, 20);

        let cancel = AtomicBool::new(false);
        to_playable(&origen, &destino, &cancel, &mut |_| {})
            .expect("el destino .cvpart tiene que valer igual");

        let bytes = std::fs::metadata(&destino).expect("hay copia").len();
        assert!(bytes > 0, "la copia esta vacia");

        /* Y lo que hay dentro es un MP4 de verdad, no bytes sueltos: se
         * comprueba volviéndolo a abrir con el propio conversor. */
        let otra = root.0.join("otra.mp4");
        to_playable(&destino, &otra, &AtomicBool::new(false), &mut |_| {})
            .expect("el parcial tiene que ser un MP4 legible");
    }

    /// El sonido de la copia dura lo que el del origen, con una fuente
    /// **mono** —que es donde todas las demás pruebas miraban a otro lado.
    ///
    /// # Lo que esta prueba SÍ cubre
    ///
    /// Que una entrada que no es 48 kHz estéreo sobrevive a la conversión
    /// con su duración intacta, medida sobre el sonido **decodificado** y
    /// no sobre la duración del contenedor. Esa distinción es media
    /// lección del fallo: la duración del contenedor la escribe el
    /// escritor a partir de las marcas de tiempo, que son correctas
    /// aunque el contenido vaya al cuádruple de velocidad. Comparar
    /// contenedores fue lo que dio por buena una conversión que sonaba a
    /// ardilla.
    ///
    /// # Lo que NO cubre, y hay que saberlo
    ///
    /// **No reproduce el fallo de la tarjeta.** Se intentó: con la salida
    /// cableada a 48 kHz estéreo otra vez, esta prueba sigue pasando,
    /// porque cuando la frecuencia de entrada es legal para el AAC el
    /// escritor interpone el remuestreador por su cuenta y tapa la
    /// discrepancia.
    ///
    /// La tarjeta va a **24 kHz**, que el codificador AAC de Windows NO
    /// acepta —`MFCreateSinkWriter` responde `0xC00D36B4` al pedirlo—, así
    /// que **no se puede fabricar aquí un archivo como el de la cámara**:
    /// la propia herramienta con la que se escribiría el señuelo se niega
    /// a producirlo. Por eso el caso real vive en `transcode_real`, que
    /// corre contra un archivo de verdad cuando se le da `CYBERVIEW_VIDEO`.
    ///
    /// Se deja escrito para que nadie vuelva a gastar la tarde en
    /// intentarlo.
    #[test]
    fn el_sonido_de_la_copia_dura_lo_mismo_que_el_del_origen() {
        let root = TempRoot::new();
        let origen = root.0.join("mono-44k.mp4");
        let destino = root.0.join("copia.mp4");

        make_test_media_with_audio_at(&origen, 320, 240, 30, 44_100, 1);

        let cancel = AtomicBool::new(false);
        to_playable(&origen, &destino, &cancel, &mut |_| {})
            .expect("un video de 44,1 kHz mono tiene que convertirse");

        let antes = audio_seconds(&origen);
        let despues = audio_seconds(&destino);

        assert!(antes > 0.5, "el origen de prueba se quedó sin sonido: {antes:.3} s");

        /* Un 10 % de margen: el AAC trabaja en tramas de 1024 muestras y
         * rellena la última, así que la copia puede pasarse por unas
         * centésimas. Lo que se caza aquí es un factor de 2 o de 4, no una
         * trama de más. */
        let razon = despues / antes;
        assert!(
            (0.9..=1.1).contains(&razon),
            "el sonido de la copia dura {despues:.3} s contra {antes:.3} s del origen (x{razon:.2})"
        );
    }

    /// A qué frecuencia se le pide el PCM al lector.
    ///
    /// Es la mitad del arreglo de la ardilla que SÍ cabe en una prueba
    /// rápida: el codificador AAC de Windows solo acepta 44,1 y 48 kHz, y
    /// lo que graban estas cámaras —24 o 32— hay que remuestrearlo. Lo
    /// que no se puede es dejarlo pasar y reetiquetarlo, que es lo que
    /// pasaba.
    #[test]
    #[cfg(windows)]
    fn la_frecuencia_de_destino_es_una_que_el_aac_acepta() {
        use super::windows_impl::aac_rate_for;

        /* La tarjeta de referencia. */
        assert_eq!(aac_rate_for(24_000), 48_000);
        /* Otras compactas de la misma época. */
        assert_eq!(aac_rate_for(32_000), 48_000);
        assert_eq!(aac_rate_for(22_050), 48_000);
        /* Y lo que ya vale se queda como está: remuestrear de 48 a 48 solo
         * cuesta calidad. */
        assert_eq!(aac_rate_for(44_100), 44_100);
        assert_eq!(aac_rate_for(48_000), 48_000);
    }

    /// Cancelar corta el bucle y no deja el destino como bueno.
    #[test]
    fn cancelar_corta() {
        let root = TempRoot::new();
        let origen = root.0.join("origen.mp4");
        let destino = root.0.join("copia.mp4");

        make_test_video(&origen, 320, 240, 60);

        let cancel = AtomicBool::new(true);
        let resultado = to_playable(&origen, &destino, &cancel, &mut |_| {});

        assert!(resultado.is_err(), "con la bandera puesta no puede terminar");
    }

    /// La conversión contra un archivo DE VERDAD, el que falla.
    ///
    /// # Por qué existe y por qué está marcada `#[ignore]`
    ///
    /// Porque lo que se rompe no se rompe aquí. Los vídeos de las otras
    /// pruebas los escribe esta misma máquina con el mismo codificador que
    /// se está probando, así que pasan siempre — y el archivo de una
    /// cámara de 2011 con un códec que WebView2 no lleva no se parece en
    /// nada a eso.
    ///
    /// Esta prueba corta por lo sano: coge la ruta de una variable de
    /// entorno y convierte. No pasa por la interfaz, ni por el comando, ni
    /// por los eventos, ni por la caché, así que separa las dos cosas que
    /// desde la pantalla se ven idénticas: "Media Foundation no puede con
    /// este archivo" y "el puente entre Rust y el visor está mal".
    ///
    /// ```powershell
    /// $env:CYBERVIEW_VIDEO = "E:\DCIM\100MSDCF\M4H04768.MP4"
    /// cargo test --manifest-path src-tauri/Cargo.toml --lib transcode_real -- --ignored --nocapture
    /// ```
    ///
    /// Sin la variable no hace nada: `#[ignore]` la deja fuera de
    /// `cargo test`, y aunque se pida a mano, sin ruta se salta. Una
    /// prueba que dependa de un archivo que no está en el repositorio no
    /// puede formar parte de la suite.
    #[test]
    #[ignore = "necesita CYBERVIEW_VIDEO con la ruta de un video real"]
    fn transcode_real() {
        let Ok(origen) = std::env::var("CYBERVIEW_VIDEO") else {
            eprintln!("sin CYBERVIEW_VIDEO no hay nada que convertir");
            return;
        };

        let origen = std::path::PathBuf::from(origen);
        eprintln!("origen: {}", origen.display());
        match std::fs::metadata(&origen) {
            Ok(meta) => eprintln!("       {} bytes", meta.len()),
            Err(e) => {
                eprintln!("no se puede leer: {e}");
                panic!("el archivo no existe o no se puede abrir");
            }
        }

        let root = TempRoot::new();
        let destino = root.0.join("copia.mp4");
        let cancel = AtomicBool::new(false);

        let comienzo = std::time::Instant::now();
        let mut ultimo = 0.0f64;
        let resultado = to_playable(&origen, &destino, &cancel, &mut |fraccion| {
            if fraccion - ultimo >= 0.1 {
                ultimo = fraccion;
                eprintln!("  {:.0}%", fraccion * 100.0);
            }
        });

        match resultado {
            Ok(()) => {
                /* Y lo que de verdad importa del sonido: que dure lo
                 * mismo. Es el único sitio donde el caso de la tarjeta
                 * —24 kHz mono, que el AAC no sabe codificar y hay que
                 * remuestrear— se puede comprobar de punta a punta, porque
                 * un señuelo así no se puede fabricar con Media Foundation.
                 * Ver `el_sonido_de_la_copia_dura_lo_mismo_que_el_del_origen`. */
                let antes = audio_seconds(&origen);
                let despues = audio_seconds(&destino);
                eprintln!("    sonido: origen {antes:.3} s  copia {despues:.3} s");
                if antes > 0.5 {
                    let razon = despues / antes;
                    assert!(
                        (0.9..=1.1).contains(&razon),
                        "el sonido de la copia dura {despues:.3} s contra {antes:.3} s del                          origen (x{razon:.2}): eso es la ardilla"
                    );
                }

                let bytes = std::fs::metadata(&destino).map(|m| m.len()).unwrap_or(0);
                eprintln!(
                    "OK  {bytes} bytes en {:.1} s",
                    comienzo.elapsed().as_secs_f64()
                );
                assert!(bytes > 0, "la copia salio vacia");
            }
            Err(error) => {
                /* El `detail` es lo único que importa: trae el paso y el
                 * HRESULT. El `Display` de `CvError` es la frase para el
                 * usuario y aquí no dice nada. */
                eprintln!("FALLO  {error:?}");
                panic!("la conversion fallo; mira el detail de arriba");
            }
        }
    }

    /// Un archivo que no es un vídeo da error y no revienta.
    #[test]
    fn lo_que_no_es_video_da_error() {
        let root = TempRoot::new();
        let falso = root.0.join("notas.txt");
        std::fs::write(&falso, b"esto no es un video").unwrap();

        let cancel = AtomicBool::new(false);
        assert!(to_playable(&falso, &root.0.join("x.mp4"), &cancel, &mut |_| {}).is_err());
    }

    /// Escribe un MP4 H.264 con `frames` fotogramas de color plano.
    ///
    /// Es el escritor de Media Foundation otra vez, pero al revés: aquí se
    /// le dan fotogramas NV12 hechos a mano en vez de leerlos de un
    /// archivo.
    fn make_test_video(path: &std::path::Path, width: u32, height: u32, frames: u32) {
        make_test_media(path, width, height, frames, None);
    }

    /// Cuánto sonido hay DENTRO del archivo, en segundos.
    ///
    /// No es la duración del contenedor, y la diferencia es justo el
    /// fallo que esta prueba vigila: la duración del contenedor la
    /// escribe el escritor a partir de las marcas de tiempo, que son
    /// correctas aunque el contenido no lo sea. Esto decodifica y cuenta
    /// los bytes, que es lo que se oye.
    ///
    /// # La trampa de la que hay que salir para medir esto
    ///
    /// Se le pide el PCM **en los términos nativos del propio archivo** y
    /// con el tipo COMPLETO, y las dos cosas importan.
    ///
    /// Pedirlo sin especificar —solo tipo mayor y subtipo— parece lo
    /// natural y es justo lo que no se puede hacer: Media Foundation
    /// responde con un tipo que dice **48 kHz estéreo** y después entrega
    /// los bytes de 24 kHz mono que hay en el archivo, sin convertirlos.
    /// Reetiqueta. Medido así, el original de la cámara daba 1,493 s en
    /// vez de sus 5,973 s reales, y la prueba acusaba a la copia de un
    /// fallo que estaba en el metro.
    ///
    /// Es **la misma trampa** que causó la ardilla en `setup_audio`, vista
    /// desde el otro lado: allí se le pedía un PCM a medias, MF contestaba
    /// que sí, y lo que llegaba no era lo que decía ser.
    ///
    /// Midiendo en lo nativo no hay conversión de por medio, así que no
    /// hay nada que MF pueda fingir: los bytes son los que son.
    fn audio_seconds(path: &std::path::Path) -> f64 {
        use windows::core::HSTRING;
        use windows::Win32::Media::MediaFoundation::*;
        use windows::Win32::System::Com::{
            CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED,
        };

        // SAFETY: la receta del SourceReader, con los punteros apuntando a
        // locales que viven más que cada llamada.
        unsafe {
            let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            MFStartup(MF_VERSION, MFSTARTUP_NOSOCKET).unwrap();

            let reader =
                MFCreateSourceReaderFromURL(&HSTRING::from(path.as_os_str()), None).unwrap();

            let stream = MF_SOURCE_READER_FIRST_AUDIO_STREAM.0 as u32;
            reader
                .SetStreamSelection(MF_SOURCE_READER_ALL_STREAMS.0 as u32, false)
                .unwrap();
            reader.SetStreamSelection(stream, true).unwrap();

            /* Lo que el archivo dice de sí mismo. */
            let native = reader.GetNativeMediaType(stream, 0).unwrap();
            let rate = native.GetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND).unwrap();
            let channels = native.GetUINT32(&MF_MT_AUDIO_NUM_CHANNELS).unwrap();
            let bits = 16u32;
            let block = channels * bits / 8;

            /* Y se le pide exactamente eso, completo: así no hay
             * remuestreo de por medio y los bytes no pueden mentir. */
            let pcm = MFCreateMediaType().unwrap();
            pcm.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio).unwrap();
            pcm.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_PCM).unwrap();
            pcm.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, bits).unwrap();
            pcm.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, rate).unwrap();
            pcm.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, channels).unwrap();
            pcm.SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, block).unwrap();
            pcm.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, rate * block).unwrap();
            reader.SetCurrentMediaType(stream, None, &pcm).unwrap();

            let mut bytes: u64 = 0;
            loop {
                let mut flags = 0u32;
                let mut sample: Option<IMFSample> = None;
                reader
                    .ReadSample(stream, 0, None, Some(&mut flags), None, Some(&mut sample))
                    .unwrap();

                if flags & MF_SOURCE_READERF_ENDOFSTREAM.0 as u32 != 0 {
                    break;
                }
                let Some(sample) = sample else { continue };
                bytes += u64::from(sample.GetTotalLength().unwrap());
            }

            let seconds = bytes as f64 / f64::from(rate * block);

            /* Soltar COM antes de apagar la plataforma, como en
             * `make_test_media`: liberar una interfaz cuando ya no hay COM
             * se lleva el proceso entero sin dejar un mensaje. */
            drop(native);
            drop(pcm);
            drop(reader);

            let _ = MFShutdown();
            if hr.is_ok() {
                CoUninitialize();
            }

            seconds
        }
    }

    /// Igual, pero con pista de sonido a 48 kHz estéreo.
    fn make_test_media_with_audio(path: &std::path::Path, width: u32, height: u32, frames: u32) {
        make_test_media(path, width, height, frames, Some((48_000, 2)));
    }

    /// Y con la frecuencia y los canales que se pidan.
    ///
    /// Existe porque todas las demás pruebas usaban 48 kHz estéreo, que
    /// era **exactamente** lo que el conversor tenía cableado en su tipo
    /// de salida: con esa entrada no podía haber discrepancia, así que la
    /// ardilla era invisible. Una prueba que usa las entradas cómodas
    /// prueba otra cosa distinta de la que corre de verdad — la misma
    /// lección que dejó escrita la prueba del `.cvpart`.
    fn make_test_media_with_audio_at(
        path: &std::path::Path,
        width: u32,
        height: u32,
        frames: u32,
        rate: u32,
        channels: u32,
    ) {
        make_test_media(path, width, height, frames, Some((rate, channels)));
    }

    fn make_test_media(
        path: &std::path::Path,
        width: u32,
        height: u32,
        frames: u32,
        audio_cfg: Option<(u32, u32)>,
    ) {
        use windows::core::HSTRING;
        use windows::Win32::Media::MediaFoundation::*;
        use windows::Win32::System::Com::{
            CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED,
        };

        // SAFETY: todo el bloque es la receta estándar del SinkWriter, con
        // punteros que apuntan a locales que viven más que cada llamada.
        unsafe {
            let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            MFStartup(MF_VERSION, MFSTARTUP_NOSOCKET).unwrap();

            let writer = MFCreateSinkWriterFromURL(&HSTRING::from(path.as_os_str()), None, None)
                .unwrap();

            let pack = |high: u32, low: u32| (u64::from(high) << 32) | u64::from(low);

            let out = MFCreateMediaType().unwrap();
            out.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video).unwrap();
            out.SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_H264).unwrap();
            out.SetUINT32(&MF_MT_AVG_BITRATE, 800_000).unwrap();
            out.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32).unwrap();
            out.SetUINT64(&MF_MT_FRAME_SIZE, pack(width, height)).unwrap();
            out.SetUINT64(&MF_MT_FRAME_RATE, pack(30, 1)).unwrap();
            out.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pack(1, 1)).unwrap();
            let stream = writer.AddStream(&out).unwrap();

            let input = MFCreateMediaType().unwrap();
            input.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video).unwrap();
            input.SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_NV12).unwrap();
            input.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32).unwrap();
            input.SetUINT64(&MF_MT_FRAME_SIZE, pack(width, height)).unwrap();
            input.SetUINT64(&MF_MT_FRAME_RATE, pack(30, 1)).unwrap();
            input.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pack(1, 1)).unwrap();
            writer.SetInputMediaType(stream, &input, None).unwrap();

            /* La pista de sonido, cuando se pide. Silencio: lo que se
             * prueba es que el contenedor lleva dos pistas y que el
             * conversor las negocia, no cómo suena. */
            let audio = if let Some((rate, channels)) = audio_cfg {
                let block = channels * 2; // 16 bits = 2 bytes por muestra

                let aac = MFCreateMediaType().unwrap();
                aac.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio).unwrap();
                aac.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_AAC).unwrap();
                aac.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16).unwrap();
                aac.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, rate).unwrap();
                aac.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, channels).unwrap();
                aac.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 16_000).unwrap();
                let index = writer.AddStream(&aac).unwrap();

                let pcm = MFCreateMediaType().unwrap();
                pcm.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio).unwrap();
                pcm.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_PCM).unwrap();
                pcm.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16).unwrap();
                pcm.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, rate).unwrap();
                pcm.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, channels).unwrap();
                pcm.SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, block).unwrap();
                pcm.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, rate * block).unwrap();
                writer.SetInputMediaType(index, &pcm, None).unwrap();

                Some((index, pcm))
            } else {
                None
            };

            writer.BeginWriting().unwrap();

            // NV12: un plano de luma y medio de croma.
            let luma = (width * height) as usize;
            let total = luma + luma / 2;
            let step = 10_000_000i64 / 30; // 100 ns por fotograma a 30 fps

            for i in 0..frames {
                let buffer = MFCreateMemoryBuffer(total as u32).unwrap();
                let mut data: *mut u8 = std::ptr::null_mut();
                buffer.Lock(&mut data, None, None).unwrap();
                // Luma que sube con el fotograma, croma neutro.
                std::ptr::write_bytes(data, (16 + i * 3) as u8, luma);
                std::ptr::write_bytes(data.add(luma), 128, total - luma);
                buffer.Unlock().unwrap();
                buffer.SetCurrentLength(total as u32).unwrap();

                let sample = MFCreateSample().unwrap();
                sample.AddBuffer(&buffer).unwrap();
                sample.SetSampleTime(i64::from(i) * step).unwrap();
                sample.SetSampleDuration(step).unwrap();
                writer.WriteSample(stream, &sample).unwrap();
            }

            /* El sonido, en trozos de un fotograma. A 48 kHz estéreo de
             * 16 bits, 1/30 de segundo son 1600 muestras de 4 bytes; con
             * otra configuración, lo que salga de la misma cuenta. */
            if let Some((index, _)) = &audio {
                let (rate, channels) = audio_cfg.unwrap();
                let bytes = (rate / 30) * channels * 2;
                for i in 0..frames {
                    let buffer = MFCreateMemoryBuffer(bytes).unwrap();
                    let mut data: *mut u8 = std::ptr::null_mut();
                    buffer.Lock(&mut data, None, None).unwrap();
                    std::ptr::write_bytes(data, 0, bytes as usize);
                    buffer.Unlock().unwrap();
                    buffer.SetCurrentLength(bytes).unwrap();

                    let sample = MFCreateSample().unwrap();
                    sample.AddBuffer(&buffer).unwrap();
                    sample.SetSampleTime(i64::from(i) * step).unwrap();
                    sample.SetSampleDuration(step).unwrap();
                    writer.WriteSample(*index, &sample).unwrap();
                }
            }

            writer.Finalize().unwrap();

            drop(audio);

            /* Soltar los objetos ANTES de apagar la plataforma.
             *
             * Sin este `drop`, `writer`, `out`, `input` y compañía son
             * locales del bloque y se sueltan al SALIR de él, o sea
             * después de `MFShutdown` y `CoUninitialize`: liberar una
             * interfaz COM cuando ya no hay COM es una violación de
             * acceso, y el proceso se va entero sin dejar ni un mensaje.
             * Costó una sesión de instrumentar a mano para verlo.
             *
             * En `to_playable` esto sale gratis y no por suerte: los
             * guardas se declaran los PRIMEROS, así que Rust los suelta
             * los ÚLTIMOS. */
            drop(writer);
            drop(out);
            drop(input);

            let _ = MFShutdown();
            if hr.is_ok() {
                CoUninitialize();
            }
        }
    }
}
