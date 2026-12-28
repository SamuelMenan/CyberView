//! Entrar y salir de COM. Lo usan la miniatura del Shell y la conversión.

use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};

/// Deja COM listo y dice si hay que cerrarlo al salir.
///
/// `RPC_E_CHANGED_MODE` significa "este hilo ya está en otro modelo de
/// apartamento", que pasa porque los hilos de `spawn_blocking` se
/// reutilizan. No es un fallo: se sigue, y **no** se llama a
/// `CoUninitialize`, porque quien inicializó ese apartamento no fuimos
/// nosotros y cerrarlo le rompería el suyo.
pub struct ComGuard(bool);

impl ComGuard {
    pub fn enter() -> Self {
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
