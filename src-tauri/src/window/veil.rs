//! El telón: la ventana cambia de forma sin que se vean las costuras.
//!
//! Pasar de tamaño completo a la silueta son tres cambios —tamaño,
//! contenido y recorte— que llegan de procesos distintos. A la vista, durante
//! unas décimas se mezclaban las piezas de los dos modos.
//!
//! Así que la ventana se tapa con su propia foto, cambia detrás, y cuando el
//! frontend dice que está colocada la foto se encoge o crece hasta el sitio
//! nuevo mientras se convierte en la ventana de verdad. Es la animación de
//! maximizar de Windows, con dos contenidos en vez de uno.
//!
//! Todo lo mueve el compositor (miniaturas de DWM): escala en la gráfica, va
//! a la frecuencia de la pantalla y respeta la silueta.
//!
//! # Nunca se queda tapada
//!
//! Una ventana que no vuelve parece un programa que se ha cerrado. Si nadie
//! la descubre en `WATCHDOG`, se descubre sola.

use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::{mpsc, Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use tauri::{Manager, WebviewWindow};

const MOVE: Duration = Duration::from_millis(280);
const WATCHDOG: Duration = Duration::from_millis(1200);

/// Un rectángulo de la pantalla, en píxeles físicos.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Area {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

#[derive(Default)]
struct Curtain {
    reveal: AtomicBool,
    /// Llega otro cambio: se termina sin acabar el movimiento.
    skip: AtomicBool,
}

/// Los cerrojos se sueltan antes de tocar la ventana: hacerlo desde otro hilo
/// espera al principal, y el principal también pasa por aquí.
#[derive(Default)]
pub struct Veil {
    current: Mutex<Option<Arc<Curtain>>>,
    maximized: AtomicBool,
}

impl Veil {
    fn current(&self) -> Option<Arc<Curtain>> {
        self.current.lock().unwrap_or_else(PoisonError::into_inner).clone()
    }

    /// Reserva el telón. `None` si ya hay uno.
    fn claim(&self) -> Option<Arc<Curtain>> {
        let mut slot = self.current.lock().unwrap_or_else(PoisonError::into_inner);
        if slot.is_some() {
            return None;
        }
        let curtain = Arc::new(Curtain::default());
        *slot = Some(curtain.clone());
        Some(curtain)
    }

    fn release(&self) {
        *self.current.lock().unwrap_or_else(PoisonError::into_inner) = None;
    }
}

/// Tapa la ventana con su foto y vuelve cuando ya se puede cambiar. Nunca
/// desde el hilo principal.
pub fn conceal(window: &WebviewWindow, animate: bool) {
    let veil = window.state::<Veil>();
    if let Some(playing) = veil.current() {
        if !playing.reveal.load(SeqCst) {
            return;
        }
        playing.skip.store(true, SeqCst);
        let start = Instant::now();
        while veil.current().is_some() && start.elapsed() < WATCHDOG {
            std::thread::sleep(Duration::from_millis(4));
        }
    }
    let Some(curtain) = veil.claim() else { return };
    let (ready, wait) = mpsc::channel();
    let window = window.clone();
    std::thread::spawn(move || {
        let scene = if animate { native::Scene::new(&window) } else { None };
        native::cloak(&window, true);
        let _ = ready.send(());
        perform(&window, &curtain, scene);
    });
    let _ = wait.recv_timeout(WATCHDOG);
}

/// La ventana está colocada: que empiece el movimiento.
pub fn reveal(window: &WebviewWindow) {
    if let Some(curtain) = window.state::<Veil>().current() {
        curtain.reveal.store(true, SeqCst);
    }
}

/// Windows ha cambiado el tamaño de la ventana.
///
/// Si ha pasado de maximizada a normal o al revés sin que se lo pidiéramos
/// —`Win`+flechas—, se tapa hasta que esté colocada. Aquí no hay movimiento:
/// ya es tarde para la foto, y de una ventana recién cambiada el compositor
/// no da imagen. Minimizarla no es un cambio de modo.
pub fn on_resized(window: &WebviewWindow) {
    let Some(maximized) = native::maximized(window) else { return };
    let veil = window.state::<Veil>();
    let before = veil.maximized.swap(maximized, SeqCst);
    /* Al arrancar se coloca escondida: no hay nada que tapar. */
    if before == maximized || !window.is_visible().unwrap_or(false) {
        return;
    }
    let Some(curtain) = veil.claim() else { return };
    native::cloak(window, true);
    let window = window.clone();
    std::thread::spawn(move || perform(&window, &curtain, None));
}

/// Espera a que la ventana esté puesta, hace el movimiento y la descubre.
fn perform(window: &WebviewWindow, curtain: &Curtain, scene: Option<native::Scene>) {
    let start = Instant::now();
    while !curtain.reveal.load(SeqCst) && start.elapsed() < WATCHDOG {
        native::pump();
        std::thread::sleep(Duration::from_millis(4));
    }
    /* Desde aquí ya se está enseñando, también si lo pidió el reloj. */
    curtain.reveal.store(true, SeqCst);
    if let Some(scene) = &scene {
        scene.play(window, &curtain.skip);
    }
    native::cloak(window, false);
    /* La ventana ya está debajo cuando se retira la foto. */
    native::next_frame();
    native::next_frame();
    drop(scene);
    window.state::<Veil>().release();
}

/// Sale deprisa y se posa despacio, como las ventanas de Windows.
fn ease(progress: f32) -> f32 {
    1.0 - (1.0 - progress.clamp(0.0, 1.0)).powi(3)
}

fn between(from: Area, to: Area, at: f32) -> Area {
    let mix = |a: i32, b: i32| (a as f32 + (b - a) as f32 * at).round() as i32;
    Area {
        left: mix(from.left, to.left),
        top: mix(from.top, to.top),
        right: mix(from.right, to.right),
        bottom: mix(from.bottom, to.bottom),
    }
}

/// La opacidad de la foto y la de la ventana nueva.
///
/// La nueva se pone debajo y solo entonces se va la foto, que está encima:
/// si las dos fueran translúcidas se vería el escritorio a través.
fn mix(progress: f32) -> (u8, u8) {
    let part = |from: f32, to: f32| ((progress - from) / (to - from)).clamp(0.0, 1.0);
    let new = part(0.0, 0.12);
    let old = 1.0 - part(0.12, 0.6);
    ((old * 255.0).round() as u8, (new * 255.0).round() as u8)
}

/* Ningún fallo de aquí se propaga: sin telón la ventana cambia igual, solo
 * que de golpe. */
#[cfg(windows)]
mod native {
    use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
    use std::time::Instant;

    use tauri::WebviewWindow;
    use windows::core::{w, BOOL};
    use windows::Win32::Foundation::{HWND, POINT, RECT};
    use windows::Win32::Graphics::Dwm::{
        DwmFlush, DwmRegisterThumbnail, DwmSetWindowAttribute, DwmUnregisterThumbnail,
        DwmUpdateThumbnailProperties, DWMWA_CLOAK, DWM_THUMBNAIL_PROPERTIES, DWM_TNP_OPACITY,
        DWM_TNP_RECTDESTINATION, DWM_TNP_SOURCECLIENTAREAONLY, DWM_TNP_VISIBLE,
    };
    use windows::Win32::Graphics::Gdi::{
        BitBlt, ClientToScreen, CreateCompatibleBitmap, CreateCompatibleDC, CreateRectRgn, DeleteDC,
        DeleteObject, GetDC, GetWindowRgn, OffsetRgn, ReleaseDC, SelectObject, SetWindowRgn,
        RGN_ERROR, SRCCOPY,
    };
    use windows::Win32::Storage::Xps::{PrintWindow, PRINT_WINDOW_FLAGS, PW_CLIENTONLY};
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, DispatchMessageW, GetClientRect, GetSystemMetrics,
        GetWindowRect, IsIconic, IsZoomed, PeekMessageW, SetWindowPos, HWND_TOPMOST, MSG, PM_REMOVE,
        PW_RENDERFULLCONTENT, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN,
        SM_YVIRTUALSCREEN, SWP_NOACTIVATE, SWP_NOZORDER, SWP_SHOWWINDOW, WINDOW_EX_STYLE,
        WS_EX_NOACTIVATE, WS_EX_NOREDIRECTIONBITMAP, WS_EX_TOOLWINDOW, WS_POPUP,
    };

    use super::{between, ease, mix, Area, MOVE};

    impl Area {
        fn width(self) -> i32 {
            self.right - self.left
        }
        fn height(self) -> i32 {
            self.bottom - self.top
        }
    }

    /// Si está maximizada. `None` si está minimizada, que no es un modo.
    pub fn maximized(window: &WebviewWindow) -> Option<bool> {
        let hwnd = handle(window)?;
        // SAFETY: consultas sobre una ventana propia.
        unsafe { (!IsIconic(hwnd).as_bool()).then(|| IsZoomed(hwnd).as_bool()) }
    }

    fn handle(window: &WebviewWindow) -> Option<HWND> {
        window.hwnd().ok().map(|h| HWND(h.0))
    }

    /// Lo que ocupa el contenido, sin el marco invisible que Windows deja
    /// alrededor.
    fn client_area(hwnd: HWND) -> Option<Area> {
        let mut size = RECT::default();
        let mut corner = POINT::default();
        // SAFETY: las dos llamadas escriben en variables locales.
        unsafe {
            GetClientRect(hwnd, &mut size).ok()?;
            ClientToScreen(hwnd, &mut corner).ok().ok()?;
        }
        (size.right > 0 && size.bottom > 0).then_some(Area {
            left: corner.x,
            top: corner.y,
            right: corner.x + size.right,
            bottom: corner.y + size.bottom,
        })
    }

    fn cloak_handle(hwnd: HWND, on: bool) {
        let value = BOOL::from(on);
        // SAFETY: el atributo es un BOOL y se pasa su tamaño exacto.
        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_CLOAK,
                std::ptr::from_ref(&value).cast(),
                std::mem::size_of::<BOOL>() as u32,
            );
        }
    }

    pub fn cloak(window: &WebviewWindow, on: bool) {
        if let Some(hwnd) = handle(window) {
            cloak_handle(hwnd, on);
        }
    }

    pub fn next_frame() {
        // SAFETY: sin argumentos. Si falla, solo hay que no girar en vacío.
        if unsafe { DwmFlush() }.is_err() {
            std::thread::sleep(std::time::Duration::from_millis(8));
        }
    }

    /// Las ventanas de la escena son de este hilo: si no atendiera sus
    /// mensajes, Windows las daría por colgadas.
    pub fn pump() {
        let mut message = MSG::default();
        // SAFETY: bucle de mensajes corriente sobre una variable local.
        unsafe {
            while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                DispatchMessageW(&message);
            }
        }
    }

    /// Una ventana auxiliar. Se destruye en el hilo que la creó.
    struct Helper(HWND);

    impl Helper {
        fn new(style: WINDOW_EX_STYLE, area: Area) -> Option<Self> {
            // SAFETY: `STATIC` es una clase del sistema y no se le pasa nada.
            unsafe {
                CreateWindowExW(
                    style | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
                    w!("STATIC"),
                    None,
                    WS_POPUP,
                    area.left, area.top, area.width(), area.height(),
                    None, None, None, None,
                )
            }
            .ok()
            .map(Self)
        }
    }

    impl Drop for Helper {
        fn drop(&mut self) {
            // SAFETY: la ventana es nuestra y de este hilo.
            unsafe {
                let _ = DestroyWindow(self.0);
            }
        }
    }

    struct Thumb(isize);

    impl Thumb {
        fn new(stage: &Helper, source: HWND) -> Option<Self> {
            // SAFETY: dos ventanas vivas; el identificador se libera en `drop`.
            unsafe { DwmRegisterThumbnail(stage.0, source) }.ok().map(Self)
        }

        fn draw(&self, stage: Area, at: Area, opacity: u8) {
            let properties = DWM_THUMBNAIL_PROPERTIES {
                dwFlags: DWM_TNP_RECTDESTINATION
                    | DWM_TNP_OPACITY
                    | DWM_TNP_VISIBLE
                    | DWM_TNP_SOURCECLIENTAREAONLY,
                rcDestination: RECT {
                    left: at.left - stage.left,
                    top: at.top - stage.top,
                    right: at.right - stage.left,
                    bottom: at.bottom - stage.top,
                },
                opacity,
                fVisible: true.into(),
                fSourceClientAreaOnly: true.into(),
                ..Default::default()
            };
            // SAFETY: la miniatura sigue registrada mientras exista `self`.
            unsafe {
                let _ = DwmUpdateThumbnailProperties(self.0, &properties);
            }
        }
    }

    impl Drop for Thumb {
        fn drop(&mut self) {
            // SAFETY: se registró en `new` y solo se libera aquí.
            unsafe {
                let _ = DwmUnregisterThumbnail(self.0);
            }
        }
    }

    /// Dónde ocurre el movimiento: una ventana sin superficie propia, por
    /// encima de todo, en la que solo se ven las miniaturas.
    ///
    /// El orden de los campos es el de destrucción: las miniaturas, antes que
    /// las ventanas de las que dependen.
    pub struct Scene {
        picture: (Thumb, Helper),
        /// La ventana de verdad. Se registra antes que la foto, y por eso
        /// queda debajo.
        live: Thumb,
        _stage: Helper,
        stage_area: Area,
        from: Area,
    }

    impl Scene {
        /// Con la foto de la ventana ya puesta encima de ella.
        pub fn new(window: &WebviewWindow) -> Option<Self> {
            let hwnd = handle(window)?;
            let from = client_area(hwnd)?;
            let copy = photograph(hwnd, from)?;
            // SAFETY: consultas sin efectos.
            let stage_area = unsafe {
                let (left, top) = (GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN));
                Area {
                    left,
                    top,
                    right: left + GetSystemMetrics(SM_CXVIRTUALSCREEN),
                    bottom: top + GetSystemMetrics(SM_CYVIRTUALSCREEN),
                }
            };
            let stage = Helper::new(WS_EX_NOREDIRECTIONBITMAP, stage_area)?;
            // SAFETY: la ventana es nuestra; se enseña sin quitar el foco.
            unsafe {
                let _ = SetWindowPos(
                    stage.0, Some(HWND_TOPMOST),
                    stage_area.left, stage_area.top, stage_area.width(), stage_area.height(),
                    SWP_NOACTIVATE | SWP_SHOWWINDOW,
                );
            }
            let live = Thumb::new(&stage, hwnd)?;
            let picture = Thumb::new(&stage, copy.0)?;
            picture.draw(stage_area, from, u8::MAX);
            next_frame();
            next_frame();
            Some(Self { picture: (picture, copy), live, _stage: stage, stage_area, from })
        }

        pub fn play(&self, window: &WebviewWindow, skip: &AtomicBool) {
            let Some(hwnd) = handle(window) else { return };
            let Some(to) = client_area(hwnd) else { return };
            let start = Instant::now();
            loop {
                let progress = (start.elapsed().as_secs_f32() / MOVE.as_secs_f32()).min(1.0);
                let at = between(self.from, to, ease(progress));
                let (old_opacity, new_opacity) = mix(progress);
                self.picture.0.draw(self.stage_area, at, old_opacity);
                self.live.draw(self.stage_area, at, new_opacity);
                pump();
                next_frame();
                if progress >= 1.0 || skip.load(SeqCst) {
                    break;
                }
            }
            /* La miniatura nueva se queda puesta hasta que la ventana salga. */
            cloak(window, false);
            next_frame();
            next_frame();
        }
    }

    /// La ventana tal como se ve ahora, en otra ventana oculta con su misma
    /// silueta.
    fn photograph(hwnd: HWND, area: Area) -> Option<Helper> {
        let copy = Helper::new(WINDOW_EX_STYLE(0), area)?;
        cloak_handle(copy.0, true);
        // SAFETY: ventanas vivas; cada objeto de GDI que se crea se libera
        // aquí, salvo la región, que se queda la ventana si la acepta.
        unsafe {
            let mut outer = RECT::default();
            GetWindowRect(hwnd, &mut outer).ok()?;
            let region = CreateRectRgn(0, 0, 0, 0);
            let shaped = GetWindowRgn(hwnd, region) != RGN_ERROR;
            if shaped {
                let _ = OffsetRgn(region, outer.left - area.left, outer.top - area.top);
            }
            if !shaped || SetWindowRgn(copy.0, Some(region), false) == 0 {
                let _ = DeleteObject(region.into());
            }
            let _ = SetWindowPos(
                copy.0, None, area.left, area.top, area.width(), area.height(),
                SWP_NOACTIVATE | SWP_NOZORDER | SWP_SHOWWINDOW,
            );
            pump();

            let screen = GetDC(Some(copy.0));
            let memory = CreateCompatibleDC(Some(screen));
            let bitmap = CreateCompatibleBitmap(screen, area.width(), area.height());
            let before = SelectObject(memory, bitmap.into());
            let flags = PRINT_WINDOW_FLAGS(PW_CLIENTONLY.0 | PW_RENDERFULLCONTENT);
            let taken = PrintWindow(hwnd, memory, flags).as_bool()
                && BitBlt(screen, 0, 0, area.width(), area.height(), Some(memory), 0, 0, SRCCOPY).is_ok();
            SelectObject(memory, before);
            let _ = DeleteObject(bitmap.into());
            let _ = DeleteDC(memory);
            ReleaseDC(Some(copy.0), screen);
            taken.then_some(copy)
        }
    }
}

#[cfg(not(windows))]
mod native {
    use std::sync::atomic::AtomicBool;

    use tauri::WebviewWindow;

    pub struct Scene;

    impl Scene {
        pub fn new(_: &WebviewWindow) -> Option<Self> {
            None
        }
        pub fn play(&self, _: &WebviewWindow, _: &AtomicBool) {}
    }

    pub fn maximized(_: &WebviewWindow) -> Option<bool> {
        None
    }
    pub fn cloak(_: &WebviewWindow, _: bool) {}
    pub fn next_frame() {}
    pub fn pump() {}
}

#[cfg(test)]
mod tests {
    use super::*;

    const BIG: Area = Area { left: 0, top: 0, right: 1920, bottom: 1032 };
    const SMALL: Area = Area { left: 226, top: 74, right: 1694, bottom: 958 };

    #[test]
    fn the_move_starts_and_ends_exactly_on_the_window() {
        assert_eq!(between(BIG, SMALL, ease(0.0)), BIG);
        assert_eq!(between(BIG, SMALL, ease(1.0)), SMALL);
        assert_eq!(ease(7.0), 1.0);
    }

    /// Si las dos fueran translúcidas a la vez se vería el escritorio a
    /// través del aparato.
    #[test]
    fn one_of_the_two_pictures_is_always_solid() {
        for step in 0..=100 {
            let (old, new) = mix(step as f32 / 100.0);
            assert!(old == u8::MAX || new == u8::MAX, "{step}: {old} {new}");
        }
        assert_eq!(mix(0.0), (255, 0));
        assert_eq!(mix(1.0), (0, 255));
    }

    #[test]
    fn only_one_curtain_at_a_time() {
        let veil = Veil::default();
        assert!(veil.claim().is_some());
        assert!(veil.claim().is_none());
        veil.release();
        assert!(veil.claim().is_some());
    }
}
