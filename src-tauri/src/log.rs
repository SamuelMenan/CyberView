//! El rastro de lo que falló, en un archivo local.
//!
//! Al usuario se le dice una frase y nada más (`error.rs`). Lo que esa frase
//! calla —el texto del sistema, la ruta— queda aquí, para poder saber qué
//! pasó en una máquina que no es la nuestra. No sale del equipo.
//!
//! Escribir el registro nunca puede ser otro fallo: si no se puede, se calla.

use std::fmt::Display;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::SystemTime;

use crate::error::CvError;
use crate::metadata::local_time;

/// Al llegar aquí se empieza otro y se conserva el anterior: como mucho hay
/// dos archivos de este tamaño.
const MAX_BYTES: u64 = 512 * 1024;
/// Una tarjeta rota puede dar una traza enorme.
const MAX_ENTRY: usize = 4 * 1024;

static LOG: OnceLock<Log> = OnceLock::new();

/// Empieza a registrar en `folder`, también los pánicos.
pub fn install(folder: PathBuf) {
    if LOG.set(Log::new(folder)).is_err() {
        return;
    }
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        write("panic", info);
        previous(info);
    }));
}

/// Cancelar no es un fallo y no deja rastro.
pub fn error(place: &str, error: &CvError) {
    if !matches!(error, CvError::Cancelled) {
        write(place, describe(error));
    }
}

pub fn write(place: &str, text: impl Display) {
    if let Some(log) = LOG.get() {
        log.write(place, &text.to_string());
    }
}

fn describe(error: &CvError) -> String {
    let mut text = error.code().to_string();
    if let Some(path) = error.path() {
        text.push_str(&format!(" | {}", path.display()));
    }
    if let Some(detail) = error.detail() {
        text.push_str(&format!(" | {detail}"));
    }
    text
}

struct Log {
    folder: PathBuf,
    /// Los avisos llegan de varios hilos a la vez.
    turn: Mutex<()>,
}

impl Log {
    fn new(folder: PathBuf) -> Self {
        Self { folder, turn: Mutex::new(()) }
    }

    fn write(&self, place: &str, text: &str) {
        let _turn = self.turn.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let when = local_time::naive(SystemTime::now()).unwrap_or_default();
        let text: String = text.chars().take(MAX_ENTRY).collect();
        // Sangrado, para que una línea sin sangrar sea siempre un aviso nuevo.
        let text = text.replace('\n', "\n    ");
        if let Some(mut file) = self.open() {
            let _ = writeln!(file, "{when} [{place}] {text}");
        }
    }

    fn open(&self) -> Option<File> {
        let current = self.folder.join("cyberview.log");
        if fs::metadata(&current).is_ok_and(|meta| meta.len() >= MAX_BYTES) {
            let _ = fs::rename(&current, self.folder.join("cyberview.old.log"));
        }
        fs::create_dir_all(&self.folder).ok()?;
        OpenOptions::new().create(true).append(true).open(current).ok()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempRoot;

    fn read(fx: &TempRoot, name: &str) -> String {
        fs::read_to_string(fx.path().join("logs").join(name)).unwrap_or_default()
    }

    fn log(fx: &TempRoot) -> Log {
        Log::new(fx.path().join("logs"))
    }

    #[test]
    fn keeps_what_the_user_is_not_told() {
        let fx = TempRoot::new("log");
        let failure = CvError::from_io(r"E:\DCIM\A.JPG", &std::io::Error::from_raw_os_error(5));

        log(&fx).write("scan", &describe(&failure));

        let text = read(&fx, "cyberview.log");
        assert!(text.contains("[scan] access-denied"), "{text}");
        assert!(text.contains("A.JPG") && text.contains("os error 5"), "{text}");
    }

    #[test]
    fn a_trace_stays_inside_its_own_entry() {
        let fx = TempRoot::new("log");
        log(&fx).write("page", "boom\nat A\nat B");
        assert_eq!(read(&fx, "cyberview.log").lines().filter(|l| !l.starts_with("    ")).count(), 1);
    }

    #[test]
    fn it_never_grows_past_two_files() {
        let fx = TempRoot::new("log");
        let log = log(&fx);
        let long = "x".repeat(MAX_ENTRY * 2);
        for _ in 0..400 {
            log.write("scan", &long);
        }

        let sizes: Vec<u64> = fs::read_dir(fx.path().join("logs"))
            .unwrap()
            .map(|entry| entry.unwrap().metadata().unwrap().len())
            .collect();
        assert_eq!(sizes.len(), 2);
        assert!(sizes.iter().all(|size| *size < MAX_BYTES + MAX_ENTRY as u64 + 100), "{sizes:?}");
    }

    #[test]
    fn not_being_able_to_write_is_not_another_failure() {
        let fx = TempRoot::new("log");
        let blocker = fx.file("ocupado", b"x");
        Log::new(blocker).write("scan", "nada");
    }
}
