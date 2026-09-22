//! La miniatura que Windows ya sabe hacer.
//!
//! # Por qué existe
//!
//! Porque WebView2 no decodifica el vídeo de estas cámaras. Se comprobó
//! en la aplicación, con una sonda: un `.MP4` de la tarjeta se abre, se
//! reproduce, **suena**, llega a `HAVE_ENOUGH_DATA`, no da ningún error —
//! y `videoWidth` vale `0`. Es decir: Chromium entiende el contenedor y la
//! pista de audio, y no sabe decodificar la de imagen. El caso clásico es
//! MPEG-4 Part 2, que muchas compactas escribían dentro de un `.MP4`.
//!
//! Por ahí no hay nada que hacer: ni un fotograma en un `<video>`, ni un
//! `<canvas>`, ni un truco. Lo que sí hay es que **Windows tiene esos
//! descodificadores**, y los usa para pintar las miniaturas del
//! Explorador. Esto le pide exactamente esa imagen.
//!
//! # Por qué no es ffmpeg
//!
//! `PLAN.md` §8 lo descartó: +80 MB de instalador para mejorar la vista
//! previa de unos cuantos vídeos, en un programa cuyo mandato es ser
//! ligero. Esto no añade ni un byte al instalador ni una dependencia
//! nueva: el crate `windows` ya estaba para recortar la ventana con
//! `SetWindowRgn`, y aquí solo se habilitan dos módulos más de los que ya
//! vienen en el `Cargo.lock`. Es la misma idea que `PLAN.md` §8 apuntaba
//! para el HEIC ("mejora opcional vía WIC"): usar el códec del sistema en
//! vez de traerse uno.
//!
//! # Lo que puede salir mal, y cómo sale
//!
//! - **Que Windows tampoco pueda.** Se pide con `SIIGBF_THUMBNAILONLY`, a
//!   propósito: sin esa bandera, el Shell devuelve tan contento el ICONO
//!   del tipo de archivo, y acabaríamos enseñando un icono de vídeo
//!   escalado a 256px creyendo que es un fotograma. Con ella, o hay
//!   miniatura de verdad o hay error.
//! - **Que el proveedor de miniaturas sea lento.** Lo es a veces: es código
//!   de terceros registrado en el sistema. Va dentro del `spawn_blocking`
//!   del protocolo, como el resto, y el resultado se guarda en la caché en
//!   disco, así que se paga una vez por archivo.
//! - **COM.** Hay que inicializarlo en el hilo. Los hilos de
//!   `spawn_blocking` se reutilizan, así que puede venir ya inicializado —
//!   y en otro modelo de apartamento. Eso NO es un error: se sigue
//!   adelante, que es lo que hace todo el mundo que llama a esto.
//!
//! Y solo lee. No hay aquí una sola llamada que escriba: la invariante de
//! la tarjeta, dicha otra vez en el archivo concreto.

use std::path::Path;

use crate::error::{CvError, CvResult};
use image::DynamicImage;

/// Lo que se le pide al Shell.
///
/// No es el tamaño final: `resize_to_square` recorta después al paso que
/// haya pedido la celda. Se pide generoso porque el Shell **puede devolver
/// menos** —da lo que tenga cacheado— y ampliar una miniatura de 96px a
/// 256 se nota; pedir de más no cuesta nada porque el proveedor ya tiene
/// que decodificar el fotograma de todas formas.
///
/// Subido de 512 a 1024 cuando el visor empezó a enseñar este fotograma a
/// pantalla completa: 512 se veía blando en un escenario de mil y pico.
const REQUESTED: i32 = 1024;

#[cfg(windows)]
pub fn grab(path: &Path) -> CvResult<DynamicImage> {
    windows_impl::grab(path)
}

/// Fuera de Windows no hay Shell al que preguntar. El programa es de
/// Windows (`CLAUDE.md`), pero el código compila en otros sitios y la
/// cascada tiene que poder seguir a su siguiente nivel.
#[cfg(not(windows))]
pub fn grab(path: &Path) -> CvResult<DynamicImage> {
    Err(CvError::UnsupportedFormat { path: path.to_path_buf() })
}

#[cfg(windows)]
mod windows_impl {
    use super::{CvError, CvResult, DynamicImage, Path, REQUESTED};

    use std::ffi::c_void;

    use windows::core::HSTRING;
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP, HGDIOBJ,
    };
    use windows::Win32::System::Com::{
        CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_BIGGERSIZEOK,
        SIIGBF_THUMBNAILONLY,
    };

    /// Ni un `unwrap` en todo el módulo, y no por estilo: el perfil de
    /// release lleva `panic = "abort"`, así que un `unwrap` aquí dentro no
    /// sería una miniatura fallida — sería el programa cerrándose mientras
    /// alguien hace scroll.
    fn unreadable(path: &Path, detail: impl ToString) -> CvError {
        CvError::Unreadable { path: path.to_path_buf(), detail: Some(detail.to_string()) }
    }

    /// Deja COM listo y dice si hay que cerrarlo al salir.
    ///
    /// `RPC_E_CHANGED_MODE` significa "este hilo ya está en otro modelo de
    /// apartamento", que pasa porque los hilos de `spawn_blocking` se
    /// reutilizan. No es un fallo: se sigue, y **no** se llama a
    /// `CoUninitialize`, porque quien inicializó ese apartamento no fuimos
    /// nosotros y cerrarlo le rompería el suyo.
    struct ComGuard(bool);

    impl ComGuard {
        fn enter() -> Self {
            // SAFETY: llamada de inicialización de COM, sin punteros.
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

    /// El `HBITMAP` que devuelve el Shell es nuestro y hay que soltarlo.
    /// Un `Drop` y no un `DeleteObject` al final: entre medias hay cuatro
    /// `?` que se llevarían la fuga por delante.
    struct Bitmap(HBITMAP);

    impl Drop for Bitmap {
        fn drop(&mut self) {
            // SAFETY: el handle vino de `GetImage` y no se ha soltado ya.
            let _ = unsafe { DeleteObject(HGDIOBJ(self.0 .0)) };
        }
    }

    pub fn grab(path: &Path) -> CvResult<DynamicImage> {
        let _com = ComGuard::enter();

        let wide = HSTRING::from(path.as_os_str());

        // SAFETY: `wide` vive hasta el final de la llamada; el Shell copia
        // lo que necesita.
        let factory: IShellItemImageFactory =
            unsafe { SHCreateItemFromParsingName(&wide, None) }
                .map_err(|e| unreadable(path, e))?;

        /* THUMBNAILONLY: o hay fotograma de verdad o hay error. Sin esta
         * bandera el Shell devuelve el icono del tipo de archivo y lo
         * enseñaríamos como si fuera el vídeo. */
        /* `BIGGERSIZEOK`: si el proveedor tiene una miniatura MAYOR que la
         * pedida, que la dé. Sin esta bandera devuelve la cacheada, que
         * suele ser de 256px, y el visor —que enseña este fotograma a
         * tamaño de escenario— acaba ampliando cuatro veces. */
        let size = SIZE { cx: REQUESTED, cy: REQUESTED };
        // SAFETY: `size` es por valor; el handle devuelto se envuelve
        // inmediatamente en `Bitmap`, que lo libera.
        let bitmap = Bitmap(
            unsafe { factory.GetImage(size, SIIGBF_THUMBNAILONLY | SIIGBF_BIGGERSIZEOK) }
                .map_err(|e| unreadable(path, e))?,
        );

        to_image(path, &bitmap)
    }

    /// Del `HBITMAP` de GDI a píxeles que entienda el crate `image`.
    fn to_image(path: &Path, bitmap: &Bitmap) -> CvResult<DynamicImage> {
        let mut info = BITMAP::default();
        // SAFETY: se pasa el tamaño exacto de la estructura que se espera.
        let written = unsafe {
            GetObjectW(
                HGDIOBJ(bitmap.0 .0),
                std::mem::size_of::<BITMAP>() as i32,
                Some(&mut info as *mut BITMAP as *mut c_void),
            )
        };
        if written == 0 {
            return Err(unreadable(path, "GetObjectW"));
        }

        let width = info.bmWidth;
        let height = info.bmHeight;
        if width <= 0 || height <= 0 {
            return Err(unreadable(path, "miniatura vacia"));
        }

        /* `biHeight` NEGATIVO: filas de arriba abajo.
         *
         * Un DIB se guarda al revés por omisión —la última fila primero—
         * y sin el signo la miniatura sale boca abajo. Es el error clásico
         * de esta API y no da ningún aviso: simplemente sale del revés. */
        let mut header = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let pixels = (width as usize)
            .checked_mul(height as usize)
            .and_then(|n| n.checked_mul(4))
            .ok_or_else(|| unreadable(path, "miniatura absurda"))?;
        let mut buffer = vec![0u8; pixels];

        // SAFETY: `hdc` se libera abajo pase lo que pase (no hay `?` entre
        // medias); el buffer tiene el tamaño que declara la cabecera.
        let hdc = unsafe { CreateCompatibleDC(None) };
        let copied = unsafe {
            GetDIBits(
                hdc,
                bitmap.0,
                0,
                height as u32,
                Some(buffer.as_mut_ptr() as *mut c_void),
                &mut header,
                DIB_RGB_COLORS,
            )
        };
        let _ = unsafe { DeleteDC(hdc) };

        if copied == 0 {
            return Err(unreadable(path, "GetDIBits"));
        }

        /* BGRA a RGB. El alfa se tira a propósito: el Shell lo deja a cero
         * en miniaturas opacas —no es transparencia, es que no lo rellena—
         * y respetarlo daría un fotograma invisible. Y la miniatura acaba
         * en JPEG, que no tiene alfa de todas formas. */
        let mut rgb = Vec::with_capacity(buffer.len() / 4 * 3);
        let (pixels, _) = buffer.as_chunks::<4>();
        for px in pixels {
            rgb.push(px[2]);
            rgb.push(px[1]);
            rgb.push(px[0]);
        }

        image::RgbImage::from_raw(width as u32, height as u32, rgb)
            .map(DynamicImage::ImageRgb8)
            .ok_or_else(|| unreadable(path, "buffer incompleto"))
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    use image::{Rgb, RgbImage};

    struct TempRoot(std::path::PathBuf);

    impl TempRoot {
        fn new() -> Self {
            use std::sync::atomic::{AtomicUsize, Ordering};
            static N: AtomicUsize = AtomicUsize::new(0);
            let dir = std::env::temp_dir().join(format!(
                "cyberview-shell-{}-{}",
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

    /// Mitad de arriba roja, mitad de abajo azul. Los dos colores son
    /// puros para que sobrevivan al JPEG y a cualquier reescalado.
    fn two_halves(path: &std::path::Path) {
        let mut img = RgbImage::new(320, 240);
        for (_, y, px) in img.enumerate_pixels_mut() {
            *px = if y < 120 { Rgb([255, 0, 0]) } else { Rgb([0, 0, 255]) };
        }
        img.save(path).unwrap();
    }

    /// El camino entero contra el Shell de verdad: COM, `GetImage`,
    /// `GetDIBits` y la conversión. Con un JPEG, porque de una imagen
    /// Windows siempre sabe hacer miniatura — de un vídeo depende de los
    /// códecs que tenga la máquina, y una prueba no puede depender de eso.
    #[test]
    fn el_shell_devuelve_la_miniatura_de_una_imagen() {
        let root = TempRoot::new();
        let file = root.0.join("DSC01234.JPG");
        two_halves(&file);

        let image = grab(&file).expect("el Shell tiene miniatura de un JPEG");

        assert!(image.width() > 0 && image.height() > 0);
    }

    /// Y sale DERECHA.
    ///
    /// Un DIB se guarda al revés —la última fila primero— así que sin el
    /// `biHeight` negativo la miniatura sale boca abajo. Es el fallo
    /// clásico de esta API y no avisa de nada: simplemente queda del
    /// revés, y con una foto cualquiera cuesta verlo. Con mitad roja y
    /// mitad azul, no.
    #[test]
    fn y_no_sale_boca_abajo() {
        use image::GenericImageView;

        let root = TempRoot::new();
        let file = root.0.join("DSC01235.JPG");
        two_halves(&file);

        let image = grab(&file).expect("el Shell tiene miniatura de un JPEG");
        let (w, h) = image.dimensions();

        let arriba = image.get_pixel(w / 2, h / 8);
        let abajo = image.get_pixel(w / 2, h - h / 8);

        assert!(arriba[0] > arriba[2], "la mitad de arriba tiene que ser roja: {arriba:?}");
        assert!(abajo[2] > abajo[0], "la de abajo, azul: {abajo:?}");
    }

    /// De un `.env` no hay miniatura, y eso no puede reventar: la cascada
    /// se queda sin nivel y sigue.
    #[test]
    fn lo_que_no_tiene_miniatura_da_error_y_no_panico() {
        let root = TempRoot::new();
        let file = root.0.join("notas.txt");
        std::fs::write(&file, b"nada que ver").unwrap();

        assert!(grab(&file).is_err());
    }
}
