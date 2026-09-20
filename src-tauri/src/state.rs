//! Lo que la aplicación recuerda entre comandos.
//!
//! Por ahora solo los escaneos vivos y su bandera de cancelación. La
//! caché y las colas de miniaturas vendrán aquí cuando existan
//! (`PLAN.md` §3).
//!
//! La bandera es un `Arc<AtomicBool>` y no un canal porque el walker la
//! consulta cada 64 entradas dentro de un bucle cerrado: leer un atómico
//! cuesta lo que una comparación, y recibir de un canal no.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

/// Identificador de un escaneo. Es opaco para el frontend: solo lo
/// devuelve `scan_folder` y lo vuelve a pasar a `cancel_scan`.
pub type ScanId = String;

#[derive(Default)]
pub struct AppState {
    /// Los escaneos en curso. Se quita la entrada al terminar, así que el
    /// mapa mide cuántos hay vivos, no cuántos hubo.
    scans: Mutex<HashMap<ScanId, Arc<AtomicBool>>>,
    next_id: AtomicU64,
}

impl AppState {
    /// Registra un escaneo nuevo y devuelve su id y su bandera.
    ///
    /// El id es un contador y no un hash de la ruta: escanear dos veces
    /// la misma carpeta son dos escaneos distintos, y si compartieran id
    /// cancelar el segundo mataría al primero.
    pub fn begin_scan(&self) -> (ScanId, Arc<AtomicBool>) {
        let id = format!("scan-{}", self.next_id.fetch_add(1, Ordering::Relaxed));
        let cancel = Arc::new(AtomicBool::new(false));
        self.scans.lock().unwrap().insert(id.clone(), Arc::clone(&cancel));
        (id, cancel)
    }

    /// Marca un escaneo para que pare. Devuelve `false` si ya no existe
    /// —terminó solo, o se canceló dos veces—, que **no** es un error:
    /// el usuario pidió que parase y está parado.
    pub fn cancel_scan(&self, id: &str) -> bool {
        match self.scans.lock().unwrap().get(id) {
            Some(flag) => {
                flag.store(true, Ordering::Relaxed);
                true
            }
            None => false,
        }
    }

    /// Lo llama el escaneo al terminar, haya acabado o lo hayan cortado.
    pub fn finish_scan(&self, id: &str) {
        self.scans.lock().unwrap().remove(id);
    }

    #[cfg(test)]
    fn live_scans(&self) -> usize {
        self.scans.lock().unwrap().len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_scan_gets_its_own_id_and_flag() {
        let state = AppState::default();
        let (first, flag_a) = state.begin_scan();
        let (second, flag_b) = state.begin_scan();

        assert_ne!(first, second);
        assert_eq!(state.live_scans(), 2);

        state.cancel_scan(&first);
        assert!(flag_a.load(Ordering::Relaxed));
        assert!(!flag_b.load(Ordering::Relaxed), "cancelar uno no toca al otro");
    }

    /// El caso que justifica que el id sea un contador: la misma carpeta
    /// escaneada dos veces son dos escaneos.
    #[test]
    fn scanning_the_same_folder_twice_gives_two_scans() {
        let state = AppState::default();
        let (first, flag_a) = state.begin_scan();
        let (_second, flag_b) = state.begin_scan();

        state.cancel_scan(&first);

        assert!(flag_a.load(Ordering::Relaxed));
        assert!(!flag_b.load(Ordering::Relaxed));
    }

    #[test]
    fn finishing_removes_it_from_the_registry() {
        let state = AppState::default();
        let (id, _flag) = state.begin_scan();
        assert_eq!(state.live_scans(), 1);

        state.finish_scan(&id);
        assert_eq!(state.live_scans(), 0);
    }

    /// Cancelar algo que ya terminó no es un error: el usuario pidió que
    /// parase y está parado.
    #[test]
    fn cancelling_an_unknown_scan_is_not_an_error() {
        let state = AppState::default();
        assert!(!state.cancel_scan("scan-404"));

        let (id, _flag) = state.begin_scan();
        state.finish_scan(&id);
        assert!(!state.cancel_scan(&id));
    }

    #[test]
    fn cancelling_twice_is_harmless() {
        let state = AppState::default();
        let (id, flag) = state.begin_scan();

        assert!(state.cancel_scan(&id));
        assert!(state.cancel_scan(&id));
        assert!(flag.load(Ordering::Relaxed));
    }
}
