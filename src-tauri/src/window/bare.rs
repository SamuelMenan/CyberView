//! Que Windows no pinte su barra de título.
//!
//! La ventana no la enseña (`decorations: false`), pero para el sistema la
//! sigue teniendo, y la vuelve a pintar cada vez que gana o pierde el foco.
//! Debajo de una página opaca no se veía. Con el canto de la silueta
//! translúcido se transparentaba: un punteado blanco en los primeros 30
//! píxeles de alto, y solo ahí.
//!
//! No se quita el estilo `WS_CAPTION`: es el que da la animación de maximizar
//! y el encaje con la barra de tareas. Se le contesta que ya está pintada.

use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{WM_NCACTIVATE, WM_NCPAINT};

/// Los dos con los que el tema clásico repinta el título y el marco. No están
/// en la documentación ni en el crate.
const WM_NCUAHDRAWCAPTION: u32 = 0x00AE;
const WM_NCUAHDRAWFRAME: u32 = 0x00AF;

const ID: usize = 1;

/// Desde el hilo de la ventana y antes de enseñarla.
pub fn install(window: &tauri::WebviewWindow) {
    if let Ok(hwnd) = window.hwnd() {
        // SAFETY: la ventana es nuestra y de este hilo; `proc` no guarda nada.
        // Si falla, la barra asoma por el canto y nada más.
        unsafe {
            let _ = SetWindowSubclass(HWND(hwnd.0), Some(proc), ID, 0);
        }
    }
}

unsafe extern "system" fn proc(
    hwnd: HWND, message: u32, wparam: WPARAM, lparam: LPARAM, _id: usize, _data: usize,
) -> LRESULT {
    match message {
        WM_NCPAINT | WM_NCUAHDRAWCAPTION | WM_NCUAHDRAWFRAME => LRESULT(0),
        /* El cambio de foco sigue su curso; el -1 es «sin repintar». */
        WM_NCACTIVATE => unsafe { DefSubclassProc(hwnd, message, wparam, LPARAM(-1)) },
        _ => unsafe { DefSubclassProc(hwnd, message, wparam, lparam) },
    }
}
