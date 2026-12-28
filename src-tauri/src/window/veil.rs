//! El velo: la ventana no se ve mientras cambia de forma.
//!
//! Pasar de tamaño completo a la silueta son tres cambios —tamaño,
//! contenido y recorte— que llegan de procesos distintos. A la vista, durante
//! unas décimas se mezclaban las piezas de los dos modos. Así que la ventana
//! se funde, cambia tapada, y vuelve cuando el frontend dice que está puesta.
//!
//! # Dos mecanismos, y por qué
//!
//! El fundido usa la opacidad de la ventana (`WS_EX_LAYERED`), pero ese
//! estilo no sirve para mantenerla oculta: `tao` reescribe los estilos en
//! cada cambio de tamaño y se lo lleva. Lo que la tapa es `DWMWA_CLOAK`, que
//! no es un estilo.
//!
//! # Nunca se queda tapada
//!
//! Una ventana que no vuelve parece un programa que se ha cerrado. Si nadie
//! la descubre en `WATCHDOG`, se descubre sola.

use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering::SeqCst};
use std::time::{Duration, Instant};

use tauri::{Manager, WebviewWindow};

const FADE_OUT: Duration = Duration::from_millis(110);
const FADE_IN: Duration = Duration::from_millis(170);
const WATCHDOG: Duration = Duration::from_millis(1200);
const STEP: Duration = Duration::from_millis(8);

/// Sin cerrojos a propósito: tocar la ventana desde otro hilo espera al
/// principal, y el principal también pasa por aquí.
pub struct Veil {
    covered: AtomicBool,
    /// Cambia con cada orden: un fundido que ya no es el último se retira.
    turn: AtomicU64,
    opacity: AtomicU8,
    maximized: AtomicBool,
}

impl Default for Veil {
    fn default() -> Self {
        Self {
            covered: AtomicBool::new(false),
            turn: AtomicU64::new(0),
            opacity: AtomicU8::new(u8::MAX),
            maximized: AtomicBool::new(false),
        }
    }
}

/// Tapa la ventana. Con `animate`, fundiéndola antes.
pub fn conceal(window: &WebviewWindow, animate: bool) {
    let veil = window.state::<Veil>();
    if veil.covered.swap(true, SeqCst) {
        return;
    }
    let turn = veil.turn.fetch_add(1, SeqCst) + 1;
    if animate {
        fade(window, &veil, turn, 0, FADE_OUT);
    }
    native::cloak(window, true);

    let window = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(WATCHDOG);
        if window.state::<Veil>().turn.load(SeqCst) == turn {
            reveal(&window, false);
        }
    });
}

/// La enseña otra vez. No hace nada si no estaba tapada.
pub fn reveal(window: &WebviewWindow, animate: bool) {
    let veil = window.state::<Veil>();
    if !veil.covered.swap(false, SeqCst) {
        return;
    }
    let turn = veil.turn.fetch_add(1, SeqCst) + 1;
    if animate {
        veil.opacity.store(0, SeqCst);
        native::set_opacity(window, 0);
    }
    native::cloak(window, false);
    if animate {
        fade(window, &veil, turn, u8::MAX, FADE_IN);
    }
    if veil.turn.load(SeqCst) == turn {
        veil.opacity.store(u8::MAX, SeqCst);
        native::clear_opacity(window);
    }
}

/// Windows ha cambiado el tamaño. Si ha pasado de maximizada a normal o al
/// revés sin que se lo pidiéramos —`Win`+flechas, doble clic en el título—,
/// se tapa en el acto. Minimizarla no es un cambio de modo.
pub fn on_resized(window: &WebviewWindow) {
    if window.is_minimized().unwrap_or(false) {
        return;
    }
    let maximized = window.is_maximized().unwrap_or(false);
    let before = window.state::<Veil>().maximized.swap(maximized, SeqCst);
    if before != maximized && window.is_visible().unwrap_or(false) {
        conceal(window, false);
    }
}

fn fade(window: &WebviewWindow, veil: &Veil, turn: u64, to: u8, over: Duration) {
    let from = veil.opacity.load(SeqCst);
    let start = Instant::now();
    loop {
        if veil.turn.load(SeqCst) != turn {
            return;
        }
        let progress = (start.elapsed().as_secs_f32() / over.as_secs_f32()).min(1.0);
        let value = between(from, to, progress);
        veil.opacity.store(value, SeqCst);
        native::set_opacity(window, value);
        if progress >= 1.0 {
            return;
        }
        std::thread::sleep(STEP);
    }
}

/// Sale rápido y llega despacio.
fn between(from: u8, to: u8, progress: f32) -> u8 {
    let eased = 1.0 - (1.0 - progress.clamp(0.0, 1.0)).powi(2);
    (f32::from(from) + (f32::from(to) - f32::from(from)) * eased).round() as u8
}

/* Ningún fallo de aquí se propaga: sin velo la ventana cambia igual, solo
 * que a la vista. */
#[cfg(windows)]
mod native {
    use tauri::WebviewWindow;
    use windows::core::BOOL;
    use windows::Win32::Foundation::{COLORREF, HWND};
    use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_CLOAK};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetLayeredWindowAttributes, SetWindowLongPtrW, GWL_EXSTYLE, LWA_ALPHA,
        WS_EX_LAYERED,
    };

    fn handle(window: &WebviewWindow) -> Option<HWND> {
        window.hwnd().ok().map(|h| HWND(h.0))
    }

    pub fn cloak(window: &WebviewWindow, on: bool) {
        let Some(hwnd) = handle(window) else { return };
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

    pub fn set_opacity(window: &WebviewWindow, value: u8) {
        let Some(hwnd) = handle(window) else { return };
        // SAFETY: solo se añade un bit de estilo a una ventana propia.
        unsafe {
            let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let layered = style | WS_EX_LAYERED.0 as isize;
            if style != layered {
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, layered);
            }
            let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), value, LWA_ALPHA);
        }
    }

    pub fn clear_opacity(window: &WebviewWindow) {
        let Some(hwnd) = handle(window) else { return };
        // SAFETY: igual que arriba, quitando el mismo bit.
        unsafe {
            let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style & !(WS_EX_LAYERED.0 as isize));
        }
    }
}

#[cfg(not(windows))]
mod native {
    use tauri::WebviewWindow;

    pub fn cloak(_: &WebviewWindow, _: bool) {}
    pub fn set_opacity(_: &WebviewWindow, _: u8) {}
    pub fn clear_opacity(_: &WebviewWindow) {}
}

#[cfg(test)]
mod tests {
    use super::between;

    /// Un fundido que no llega al final deja la ventana medio transparente.
    #[test]
    fn a_fade_starts_and_ends_exactly_where_it_should() {
        assert_eq!(between(255, 0, 0.0), 255);
        assert_eq!(between(255, 0, 1.0), 0);
        assert_eq!(between(0, 255, 1.0), 255);
        assert_eq!(between(40, 255, 7.0), 255);
    }

    #[test]
    fn a_fade_never_goes_backwards() {
        let steps: Vec<u8> = (0..=20).map(|i| between(0, 255, i as f32 / 20.0)).collect();
        assert!(steps.windows(2).all(|pair| pair[0] <= pair[1]));
    }
}
