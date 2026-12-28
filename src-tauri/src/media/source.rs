//! Leer del origen, por turnos.
//!
//! Una tarjeta entrega 24 MB/s leyendo una foto detrás de otra y menos de 5
//! leyendo ocho a la vez: saltar de un archivo a otro le cuesta más que leer.
//! Medido con una Cyber-shot y un lector USB. Así que en una unidad extraíble
//! se lee **de una en una**, y lo que importa es a quién le toca.
//!
//! Lo urgente no espera a que acabe lo demás: entre trozo y trozo, quien lee
//! cede el sitio si hay alguien con más prisa, y sigue después donde iba.
//!
//! Aquí solo se lee.

use std::collections::HashMap;
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, OnceLock, PoisonError};

/// De menos a más prisa.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Turn {
    /// Miniaturas que nadie ha pedido todavía.
    Ahead,
    /// Fechas y medidas de toda la tarjeta.
    Details,
    /// Una miniatura definitiva.
    Thumb,
    /// Lo que se ve mientras llega la definitiva.
    Glimpse,
    /// La foto o el vídeo abierto.
    Original,
    /// Lo primero que se ve de una foto recién abierta: poco, y ya.
    Opening,
}

const TURNS: usize = 6;

/// Cada cuánto se mira si hay alguien con más prisa: unos 10 ms de tarjeta.
const CHUNK: usize = 256 * 1024;

/// En un disco del PC leer a la vez no estorba.
const SLOTS_ON_DISK: usize = 8;

#[derive(Default)]
struct Line {
    reading: usize,
    waiting: [usize; TURNS],
}

impl Line {
    fn someone_hurrier(&self, turn: Turn) -> bool {
        self.waiting[turn as usize + 1..].iter().any(|&count| count > 0)
    }
}

struct Gate {
    slots: usize,
    line: Mutex<Line>,
    moved: Condvar,
}

/// El sitio de quien está leyendo. Al soltarlo pasa el siguiente.
pub struct Place {
    gate: Arc<Gate>,
}

impl Drop for Place {
    fn drop(&mut self) {
        self.gate.lock().reading -= 1;
        self.gate.moved.notify_all();
    }
}

impl Gate {
    fn new(slots: usize) -> Arc<Self> {
        Arc::new(Self { slots, line: Mutex::default(), moved: Condvar::new() })
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Line> {
        self.line.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn enter(self: &Arc<Self>, turn: Turn) -> Place {
        let mut line = self.lock();
        line.waiting[turn as usize] += 1;
        while line.reading >= self.slots || line.someone_hurrier(turn) {
            line = self.moved.wait(line).unwrap_or_else(PoisonError::into_inner);
        }
        line.waiting[turn as usize] -= 1;
        line.reading += 1;
        drop(line);
        /* Con sitio de sobra, los que esperaban a que entrara este ya pueden. */
        self.moved.notify_all();
        Place { gate: Arc::clone(self) }
    }

    fn should_yield(&self, turn: Turn) -> bool {
        let line = self.lock();
        line.reading >= self.slots && line.someone_hurrier(turn)
    }

    fn read(self: &Arc<Self>, file: &mut impl Read, length: u64, turn: Turn, first: Place) -> io::Result<Vec<u8>> {
        let mut bytes = vec![0; usize::try_from(length).map_err(io::Error::other)?];
        let mut done = 0;
        let mut place = Some(first);
        while done < bytes.len() {
            if self.should_yield(turn) {
                /* Primero se suelta y luego se pide: al revés, con un solo
                 * sitio, se esperaría a sí mismo. */
                drop(place.take());
                place = Some(self.enter(turn));
            }
            let end = bytes.len().min(done + CHUNK);
            match file.read(&mut bytes[done..end]) {
                Ok(0) => break,
                Ok(count) => done += count,
                Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                Err(error) => return Err(error),
            }
        }
        bytes.truncate(done);
        Ok(bytes)
    }
}

fn gate_of(path: &Path) -> Arc<Gate> {
    static GATES: OnceLock<Mutex<HashMap<PathBuf, Arc<Gate>>>> = OnceLock::new();
    let root = root_of(path);
    let mut gates = GATES.get_or_init(Mutex::default).lock().unwrap_or_else(PoisonError::into_inner);
    Arc::clone(gates.entry(root).or_insert_with_key(|root| {
        Gate::new(if is_removable(root) { 1 } else { SLOTS_ON_DISK })
    }))
}

fn root_of(path: &Path) -> PathBuf {
    match path.components().next() {
        Some(Component::Prefix(prefix)) => {
            let mut root = prefix.as_os_str().to_os_string();
            root.push(r"\");
            root.into()
        }
        _ => PathBuf::from("/"),
    }
}

#[cfg(windows)]
fn is_removable(root: &Path) -> bool {
    use windows::core::HSTRING;
    use windows::Win32::Storage::FileSystem::GetDriveTypeW;
    const REMOVABLE: u32 = 2;
    const OPTICAL: u32 = 5;
    // SAFETY: la cadena vive hasta el final de la llamada.
    matches!(unsafe { GetDriveTypeW(&HSTRING::from(root.as_os_str())) }, REMOVABLE | OPTICAL)
}

#[cfg(not(windows))]
fn is_removable(_root: &Path) -> bool {
    false
}

/// Si leer de ahí es lo que más tarda.
pub fn is_card(path: &Path) -> bool {
    gate_of(path).slots == 1
}

/// Pide sitio para algo que lee por su cuenta, como el Explorador.
pub fn wait_for(path: &Path, turn: Turn) -> Place {
    gate_of(path).enter(turn)
}

pub fn read_all(path: &Path, turn: Turn) -> io::Result<Vec<u8>> {
    let gate = gate_of(path);
    let place = gate.enter(turn);
    let mut file = File::open(path)?;
    let length = file.metadata()?.len();
    gate.read(&mut file, length, turn, place)
}

/// Hasta `length` bytes desde `offset`; menos si el archivo se acaba.
pub fn read_part(path: &Path, offset: u64, length: u64, turn: Turn) -> io::Result<Vec<u8>> {
    let gate = gate_of(path);
    let place = gate.enter(turn);
    let mut file = File::open(path)?;
    /* La longitud puede venir de dentro de una foto dañada. */
    let length = length.min(file.metadata()?.len().saturating_sub(offset));
    file.seek(SeekFrom::Start(offset))?;
    gate.read(&mut file, length, turn, place)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempRoot;
    use std::sync::mpsc;
    use std::time::Duration;

    fn until(gate: &Arc<Gate>, waiting: usize) {
        while gate.lock().waiting.iter().sum::<usize>() < waiting {
            std::thread::sleep(Duration::from_millis(1));
        }
    }

    #[test]
    fn whoever_is_in_a_hurry_goes_first() {
        let gate = Gate::new(1);
        let first = gate.enter(Turn::Ahead);
        let (tx, rx) = mpsc::channel();
        for (count, turn) in [Turn::Details, Turn::Original, Turn::Thumb, Turn::Glimpse].into_iter().enumerate() {
            let (gate_there, tx) = (Arc::clone(&gate), tx.clone());
            std::thread::spawn(move || {
                let _place = gate_there.enter(turn);
                tx.send(turn).unwrap();
            });
            until(&gate, count + 1);
        }
        drop((first, tx));
        assert_eq!(rx.iter().collect::<Vec<_>>(), [Turn::Original, Turn::Glimpse, Turn::Thumb, Turn::Details]);
    }

    /// Quien lee algo largo cede a mitad y acaba con los mismos bytes.
    #[test]
    fn a_long_read_steps_aside_and_still_gets_everything() {
        struct Watched<'a>(&'a [u8], mpsc::Sender<usize>);
        impl Read for Watched<'_> {
            fn read(&mut self, into: &mut [u8]) -> io::Result<usize> {
                let count = self.0.read(into)?;
                let _ = self.1.send(self.0.len());
                Ok(count)
            }
        }
        let gate = Gate::new(1);
        let content: Vec<u8> = (0..CHUNK * 4).map(|n| (n % 251) as u8).collect();
        let (tx, left) = mpsc::channel();
        let place = gate.enter(Turn::Thumb);
        let hurried = {
            let gate = Arc::clone(&gate);
            std::thread::spawn(move || {
                let _place = gate.enter(Turn::Original);
                left.try_iter().last().unwrap_or(usize::MAX)
            })
        };
        until(&gate, 1);
        let read = gate.read(&mut Watched(&content, tx), content.len() as u64, Turn::Thumb, place).unwrap();
        assert!(read == content);
        assert!(hurried.join().unwrap() > 0, "esperó a que acabara");
    }

    #[test]
    fn on_a_disk_several_read_at_once() {
        let gate = Gate::new(2);
        let _both = (gate.enter(Turn::Ahead), gate.enter(Turn::Ahead));
        assert_eq!(gate.lock().reading, 2);
    }

    #[test]
    fn a_part_never_goes_past_the_end() {
        let root = TempRoot::new("trozo");
        let path = root.file("a.bin", b"0123456789");
        assert_eq!(read_all(&path, Turn::Thumb).unwrap(), b"0123456789");
        assert_eq!(read_part(&path, 4, 3, Turn::Thumb).unwrap(), b"456");
        assert_eq!(read_part(&path, 8, u64::MAX, Turn::Thumb).unwrap(), b"89");
        assert_eq!(read_part(&path, 99, 5, Turn::Thumb).unwrap(), b"");
        assert!(read_all(&root.path().join("no"), Turn::Thumb).is_err());
    }
}
