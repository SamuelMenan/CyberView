//! Cerrar la ventana con una copia a medias.
//!
//! La primera vez se avisa y se sigue copiando. Si se insiste, se para la
//! copia, se espera a que recoja el archivo a medio escribir y se cierra.

use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

use tauri::{CloseRequestApi, Manager, WebviewWindow};

use crate::app::events::Event;
use crate::state::AppState;

/// Cuánto vale el aviso: cerrar otra vez pasado esto vuelve a avisar.
const INSIST: Duration = Duration::from_secs(6);
/// Con tope: un disco atascado no puede impedir cerrar.
const PATIENCE: Duration = Duration::from_secs(20);

#[derive(Default)]
pub struct Closing {
    warned: Mutex<Option<Instant>>,
}

#[derive(Debug, PartialEq, Eq)]
enum Answer {
    Close,
    Warn,
    StopFirst,
}

impl Closing {
    fn ask(&self, copying: bool, now: Instant) -> Answer {
        if !copying {
            return Answer::Close;
        }
        let mut warned = self.warned.lock().unwrap_or_else(PoisonError::into_inner);
        if warned.is_some_and(|at| now.duration_since(at) < INSIST) {
            return Answer::StopFirst;
        }
        *warned = Some(now);
        Answer::Warn
    }
}

pub fn on_close(window: WebviewWindow, api: &CloseRequestApi) {
    let state = window.state::<AppState>();
    match state.closing.ask(state.imports.busy(), Instant::now()) {
        Answer::Close => {}
        Answer::Warn => {
            api.prevent_close();
            // En otro hilo, para que el cierre responda sin esperar a la ventana.
            std::thread::spawn(move || {
                // Se puede cerrar desde la barra de tareas sin verla.
                let _ = window.unminimize();
                let _ = window.set_focus();
                Event::WindowBusy {}.emit(window.app_handle());
            });
        }
        Answer::StopFirst => {
            api.prevent_close();
            state.imports.cancel_all();
            std::thread::spawn(move || {
                let since = Instant::now();
                while window.state::<AppState>().imports.busy() && since.elapsed() < PATIENCE {
                    std::thread::sleep(Duration::from_millis(50));
                }
                let _ = window.destroy();
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_warns_once_and_then_does_as_told() {
        let (closing, start) = (Closing::default(), Instant::now());
        assert_eq!(closing.ask(false, start), Answer::Close);
        assert_eq!(closing.ask(true, start), Answer::Warn);
        assert_eq!(closing.ask(true, start + Duration::from_secs(2)), Answer::StopFirst);
        assert_eq!(closing.ask(true, start + INSIST), Answer::Warn, "ya no se acuerda");
        assert_eq!(closing.ask(false, start + INSIST), Answer::Close);
    }
}
