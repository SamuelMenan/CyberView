//! El sondeo que avisa cuando se enchufa o se retira una tarjeta.
//!
//! Sondeo y no `WM_DEVICECHANGE`: lo decidió `PLAN.md` §6. Solo se emite
//! cuando la lista cambia; un evento cada 2 s sería despertar al WebView
//! para decirle lo que ya sabe.

use std::path::Path;
use std::time::Duration;

use tauri::AppHandle;

use crate::app::events::Event;
use crate::filesystem::drives;
use crate::metadata::model;

/// `PLAN.md` §6 fija los 2 segundos.
const POLL_INTERVAL: Duration = Duration::from_secs(2);

/// Qué cámara escribió esta tarjeta. `None` si no se sabe o si lo que hay
/// en ese punto de montaje no es una tarjeta.
pub fn camera_of(mount: &Path) -> Option<String> {
    drives::list()
        .iter()
        .any(|drive| drive.is_camera_card() && drive.mount == mount)
        .then(|| model::probe_card(mount))
        .flatten()
}

/// Vive lo que vive la ventana, así que no lleva cancelación.
///
/// Un hilo propio porque dormir en asíncrono pide `tokio` por su nombre
/// (`PLAN.md` §4), y dormir en el pool de bloqueo le quitaría un hilo.
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        // La de partida ya la devolvió `list_drives` al abrir.
        let mut last = drives::list();

        loop {
            std::thread::sleep(POLL_INTERVAL);

            let current = drives::list();
            if current != last {
                Event::DrivesChanged { drives: current.clone() }.emit(&app);
                last = current;
            }
        }
    });
}
