//! De punta a punta, con vídeos fabricados por la propia Media Foundation.

use std::path::Path;
use std::sync::atomic::AtomicBool;

use super::to_playable;
use crate::test_support::TempRoot;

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
    let root = TempRoot::new("transcode");
    let origen = root.path().join("origen.mp4");
    let destino = root.path().join("copia.mp4");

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
    let otra = root.path().join("otra.mp4");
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
    let root = TempRoot::new("transcode");
    let origen = root.path().join("con-audio.mp4");
    let destino = root.path().join("copia.mp4");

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
    let root = TempRoot::new("transcode");
    let origen = root.path().join("origen.mp4");
    let destino = root.path().join("a1b2c3.cvpart");

    make_test_media_with_audio(&origen, 320, 240, 20);

    let cancel = AtomicBool::new(false);
    to_playable(&origen, &destino, &cancel, &mut |_| {})
        .expect("el destino .cvpart tiene que valer igual");

    let bytes = std::fs::metadata(&destino).expect("hay copia").len();
    assert!(bytes > 0, "la copia esta vacia");

    /* Y lo que hay dentro es un MP4 de verdad, no bytes sueltos: se
     * comprueba volviéndolo a abrir con el propio conversor. */
    let otra = root.path().join("otra.mp4");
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
    let root = TempRoot::new("transcode");
    let origen = root.path().join("mono-44k.mp4");
    let destino = root.path().join("copia.mp4");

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
fn la_frecuencia_de_destino_es_una_que_el_aac_acepta() {
    use super::audio::aac_rate_for;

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

/// M8 de la auditoría: el sonido se acaba antes que la imagen.
///
/// Cada pista tiene su propio final. El bucle paraba en el primero, así que
/// un vídeo cuyo sonido dura menos perdía los últimos fotogramas.
#[test]
fn si_el_sonido_acaba_antes_no_se_pierde_imagen() {
    let root = TempRoot::new("transcode");
    let origen = root.path().join("sonido-corto.mp4");
    let destino = root.path().join("copia.mp4");
    make_test_media(&origen, 320, 240, 90, Some((48_000, 2)), 15);

    to_playable(&origen, &destino, &AtomicBool::new(false), &mut |_| {}).unwrap();

    assert_eq!(video_frames(&destino), video_frames(&origen));
}

/// Y al revés: si acaba antes la imagen, el sonido llega entero.
#[test]
fn si_la_imagen_acaba_antes_no_se_pierde_sonido() {
    let root = TempRoot::new("transcode");
    let origen = root.path().join("imagen-corta.mp4");
    let destino = root.path().join("copia.mp4");
    make_test_media(&origen, 320, 240, 15, Some((48_000, 2)), 90);

    to_playable(&origen, &destino, &AtomicBool::new(false), &mut |_| {}).unwrap();

    let razon = audio_seconds(&destino) / audio_seconds(&origen);
    assert!((0.9..=1.1).contains(&razon), "x{razon:.2}");
}

/// Cuántos fotogramas hay dentro, contados sin decodificar.
fn video_frames(path: &Path) -> u32 {
    use windows::core::HSTRING;
    use windows::Win32::Media::MediaFoundation::*;

    let _com = crate::media::com::ComGuard::enter();
    // SAFETY: igual que `audio_seconds`; el lector se suelta antes que MF.
    unsafe {
        MFStartup(MF_VERSION, MFSTARTUP_NOSOCKET).unwrap();
        let reader = MFCreateSourceReaderFromURL(&HSTRING::from(path.as_os_str()), None).unwrap();
        let stream = MF_SOURCE_READER_FIRST_VIDEO_STREAM.0 as u32;
        let mut frames = 0;
        loop {
            let mut flags = 0u32;
            let mut sample: Option<IMFSample> = None;
            reader.ReadSample(stream, 0, None, Some(&mut flags), None, Some(&mut sample)).unwrap();
            frames += u32::from(sample.is_some());
            if flags & MF_SOURCE_READERF_ENDOFSTREAM.0 as u32 != 0 {
                break;
            }
        }
        drop(reader);
        let _ = MFShutdown();
        frames
    }
}

/// Cancelar corta el bucle y no deja el destino como bueno.
#[test]
fn cancelar_corta() {
    let root = TempRoot::new("transcode");
    let origen = root.path().join("origen.mp4");
    let destino = root.path().join("copia.mp4");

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
/// Cuánto se parece la copia al original, en decibelios. Por encima de 40
/// no se distinguen.
fn likeness(original: &std::path::Path, copy: &std::path::Path) -> f64 {
    let mut errors = Vec::new();
    for at in [0.3, 0.7, 1.1, 1.9, 2.7, 3.9] {
        let (Ok(a), Ok(b)) = (super::frame_at(original, at), super::frame_at(copy, at)) else { continue };
        if a.dimensions() != b.dimensions() {
            continue;
        }
        let sum: f64 = a.as_raw().iter().zip(b.as_raw()).map(|(x, y)| (f64::from(*x) - f64::from(*y)).powi(2)).sum();
        errors.push(sum / a.as_raw().len() as f64);
    }
    let mean = errors.iter().sum::<f64>() / errors.len().max(1) as f64;
    10.0 * (255.0f64.powi(2) / mean.max(1e-9)).log10()
}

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

    let root = TempRoot::new("transcode");
    let destino = root.path().join("copia.mp4");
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
                    "el sonido de la copia dura {despues:.3} s contra {antes:.3} s del origen (x{razon:.2}): eso es la ardilla"
                );
            }

            let bytes = std::fs::metadata(&destino).map(|m| m.len()).unwrap_or(0);
            eprintln!(
                "OK  {bytes} bytes en {:.1} s",
                comienzo.elapsed().as_secs_f64()
            );
            assert!(bytes > 0, "la copia salio vacia");
            eprintln!("    parecido: {:.2} dB", likeness(&origen, &destino));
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
    let root = TempRoot::new("transcode");
    let falso = root.path().join("notas.txt");
    std::fs::write(&falso, b"esto no es un video").unwrap();

    let cancel = AtomicBool::new(false);
    assert!(to_playable(&falso, &root.path().join("x.mp4"), &cancel, &mut |_| {}).is_err());
}

/// Escribe un MP4 H.264 con `frames` fotogramas de color plano.
///
/// Es el escritor de Media Foundation otra vez, pero al revés: aquí se
/// le dan fotogramas NV12 hechos a mano en vez de leerlos de un
/// archivo.
/// Una videocámara de 1440×1080 graba para verse a 1920. El escritor de Windows
/// no guarda la forma del píxel, así que se prueba la cuenta sobre el tipo.
#[test]
fn a_wide_pixel_video_keeps_its_shape() {
    use windows::Win32::Media::MediaFoundation::*;
    let shown = |width: u64, height: u64, x: u64, y: u64| unsafe {
        let media = MFCreateMediaType().unwrap();
        media.SetUINT64(&MF_MT_FRAME_SIZE, width << 32 | height).unwrap();
        media.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, x << 32 | y).unwrap();
        super::video::display_size(&media)
    };
    assert_eq!(shown(1440, 1080, 4, 3), Some((1920, 1080)));
    assert_eq!(shown(720, 480, 8, 9), Some((720, 540)));
    assert_eq!(shown(640, 480, 1, 1), Some((640, 480)));
    assert_eq!(shown(640, 480, 0, 0), Some((640, 480)));
}

/// Cada fotograma de prueba es un poco más claro que el anterior, así que su
/// luz dice cuál es.
#[test]
fn a_snapshot_is_the_frame_on_screen() {
    let root = TempRoot::new("fotograma");
    let source = root.path().join("clip.mp4");
    make_test_video(&source, 320, 240, 60);

    let light = |at: f64| super::frame_at(&source, at).unwrap().get_pixel(160, 120).0[1];
    let expected = |frame: f64| (frame * 3.0 * 255.0 / 219.0) as i32;
    for (at, frame) in [(0.0, 0.0), (0.51, 15.0), (1.01, 30.0), (1.51, 45.0)] {
        let found = i32::from(light(at));
        assert!((found - expected(frame)).abs() <= 6, "en {at}: {found}, se esperaba {}", expected(frame));
    }
    assert!(light(99.0) > light(1.51), "más allá del final vale el último");
}

/// Los datos que enseña la ficha, contra un archivo de verdad.
#[test]
fn windows_knows_what_the_video_is() {
    let root = TempRoot::new("ficha");
    let source = root.path().join("clip.mp4");
    make_test_video(&source, 320, 240, 60);

    let info = crate::metadata::video::read(&source);
    assert_eq!((info.width, info.height), (Some(320), Some(240)));
    assert!((info.duration.unwrap() - 2.0).abs() < 0.1, "{info:?}");
    assert_eq!(info.codec.as_deref(), Some("H.264"));
}

fn make_test_video(path: &Path, width: u32, height: u32, frames: u32) {
    make_test_media(path, width, height, frames, None, 0);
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
fn audio_seconds(path: &Path) -> f64 {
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
fn make_test_media_with_audio(path: &Path, width: u32, height: u32, frames: u32) {
    make_test_media(path, width, height, frames, Some((48_000, 2)), frames);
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
    path: &Path,
    width: u32,
    height: u32,
    frames: u32,
    rate: u32,
    channels: u32,
) {
    make_test_media(path, width, height, frames, Some((rate, channels)), frames);
}

fn make_test_media(
    path: &Path,
    width: u32,
    height: u32,
    frames: u32,
    audio_cfg: Option<(u32, u32)>,
    audio_frames: u32,
) {
    make_shaped_media(path, (width, height), (1, 1), frames, audio_cfg, audio_frames);
}

/// Y con la forma de píxel que se pida: `(4, 3)` son píxeles anchos.
fn make_shaped_media(
    path: &Path,
    (width, height): (u32, u32),
    pixel: (u32, u32),
    frames: u32,
    audio_cfg: Option<(u32, u32)>,
    audio_frames: u32,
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
        out.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pack(pixel.0, pixel.1)).unwrap();
        let stream = writer.AddStream(&out).unwrap();

        let input = MFCreateMediaType().unwrap();
        input.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video).unwrap();
        input.SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_NV12).unwrap();
        input.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32).unwrap();
        input.SetUINT64(&MF_MT_FRAME_SIZE, pack(width, height)).unwrap();
        input.SetUINT64(&MF_MT_FRAME_RATE, pack(30, 1)).unwrap();
        input.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pack(pixel.0, pixel.1)).unwrap();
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
            for i in 0..audio_frames {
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
