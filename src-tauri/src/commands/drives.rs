//! `list_drives`, y el sondeo que avisa cuando algo se enchufa.
//!
//! La capa fina de `PLAN.md` §3: toda la lógica de qué es una unidad vive
//! en `filesystem::drives`; aquí solo está el reloj y el evento.
//!
//! # Por qué un sondeo y no `WM_DEVICECHANGE`
//!
//! `PLAN.md` §6 lo decidió y conviene no re-litigarlo: la forma correcta
//! de enterarse al instante de que han metido una tarjeta es enganchar el
//! window procedure de Win32, y eso añade superficie de fallo a cambio de
//! un segundo y medio. Se empieza con sondeo; si los 2s molestan, se
//! cambia en la Fase 11 con una medición delante.
//!
//! # Solo se emite cuando cambia
//!
//! Esto es lo único delicado del módulo. Un evento cada 2s durante toda
//! la vida del programa es ruido que despierta al WebView doscientas
//! veces por sesión para decirle lo que ya sabe. Se compara la lista
//! contra la anterior y solo se emite la diferencia — de ahí que `Drive`
//! derive `PartialEq` y que `list()` devuelva un orden fijo.

use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::filesystem::drives::{self, Drive};

/// `PLAN.md` §6 fija los 2 segundos.
const POLL_INTERVAL: Duration = Duration::from_secs(2);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ChangedPayload {
    drives: Vec<Drive>,
}

/// Las unidades de ahora mismo, para el primer pintado.
///
/// El sondeo llega a los 2 segundos, y una pantalla que tarda 2 segundos
/// en enterarse de que hay una tarjeta puesta parece rota. Esto es lo que
/// se pregunta al abrir; a partir de ahí manda `drives:changed`.
#[tauri::command]
pub fn list_drives() -> Vec<Drive> {
    drives::list()
}

#[tauri::command]
pub async fn detect_camera(mount: std::path::PathBuf) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let connected = drives::list().iter().any(|drive| {
            drive.is_camera_card() && std::path::Path::new(&drive.mount) == mount
        });
        connected.then(|| crate::metadata::model::probe_card(&mount)).flatten()
    })
    .await
    .ok()
    .flatten()
}

/// Arranca el sondeo. Se llama una vez, desde el `setup` de `lib.rs`.
///
/// No lleva bandera de cancelación ni registro en `AppState`, al revés
/// que el escaneo o la importación: aquellos son trabajos que el usuario
/// pide y puede parar, y este es un latido que vive lo que vive la
/// ventana. Cuando el programa se cierra, el proceso se lo lleva.
///
/// # Un hilo propio, y no el runtime
///
/// Lo evidente sería un `spawn` asíncrono con un `sleep`, pero dormir en
/// asíncrono pide `tokio` por su nombre, y `tokio` solo entra aquí de
/// forma transitiva por Tauri: declararlo para un `sleep` sería añadir
/// una dependencia a la lista deliberada de `PLAN.md` §4. La alternativa
/// —`spawn_blocking` con un `thread::sleep` dentro— es peor de lo que
/// parece: ocuparía un hilo del pool de bloqueo cada dos segundos
/// durante toda la sesión, y ese pool es el que decodifica miniaturas.
///
/// Un hilo de sistema que duerme cuesta su pila y nada más.
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        /* La lista de partida es la que ya devolvió `list_drives` al
         * abrir, así que el primer ciclo no debe emitir: si empezara en
         * vacío, emitiría un "cambio" que solo dice lo que la pantalla ya
         * está enseñando. */
        let mut last = drives::list();

        loop {
            std::thread::sleep(POLL_INTERVAL);

            let current = drives::list();
            if current == last {
                continue;
            }

            let _ = app.emit("drives:changed", ChangedPayload { drives: current.clone() });
            last = current;
        }
    });
}
