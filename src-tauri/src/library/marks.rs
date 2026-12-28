//! Las estrellas y el historial de importaciones.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use serde::{Deserialize, Serialize};

use crate::error::{CvError, CvResult};
use crate::library::file;

pub const MAX_RATING: u8 = 5;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    ratings: HashMap<String, u8>,
    imported: HashSet<String>,
    /// Cuartos de vuelta a la derecha: 1, 2 o 3.
    turns: HashMap<String, u8>,
}

pub struct Marks {
    path: PathBuf,
    saved: Mutex<Saved>,
}

impl Marks {
    /// Un archivo dañado no impide arrancar, pero tampoco se pierde: se aparta
    /// con otro nombre antes de empezar uno nuevo.
    ///
    /// Que no se deje leer es otra cosa: empezar de cero lo borraría todo al
    /// guardar la primera estrella.
    pub fn open(folder: &Path) -> CvResult<Self> {
        let path = folder.join("marks.json");
        let saved = read(&path)?.unwrap_or_default();
        Ok(Self { path, saved: Mutex::new(saved) })
    }

    pub fn rating(&self, key: &str) -> u8 {
        self.lock().ratings.get(key).copied().unwrap_or(0)
    }

    pub fn was_imported(&self, key: &str) -> bool {
        self.lock().imported.contains(key)
    }

    /// Cero estrellas es quitarlas.
    pub fn rate(&self, keys: &[String], rating: u8) -> CvResult<()> {
        self.change(|saved| {
            for key in keys {
                match rating {
                    0 => saved.ratings.remove(key),
                    stars => saved.ratings.insert(key.clone(), stars.min(MAX_RATING)),
                };
            }
        })
    }

    pub fn turns(&self, key: &str) -> u8 {
        self.lock().turns.get(key).copied().unwrap_or(0)
    }

    /// Gira `by` cuartos más desde como estuviera cada uno.
    pub fn turn(&self, keys: &[String], by: u8) -> CvResult<()> {
        self.change(|saved| {
            for key in keys {
                let now = (saved.turns.get(key).copied().unwrap_or(0) % 4 + by % 4) % 4;
                match now {
                    0 => saved.turns.remove(key),
                    turns => saved.turns.insert(key.clone(), turns),
                };
            }
        })
    }

    pub fn note_imported(&self, keys: impl IntoIterator<Item = String>) -> CvResult<()> {
        self.change(|saved| saved.imported.extend(keys))
    }

    fn change(&self, edit: impl FnOnce(&mut Saved)) -> CvResult<()> {
        let mut saved = self.lock();
        /* Desde lo que hay en el disco: otra ventana de CyberView abierta a la
         * vez puede haber puntuado también, y no hay que borrárselo. */
        let mut next = read(&self.path)?.unwrap_or_else(|| saved.clone());
        edit(&mut next);
        file::replace(&self.path, &serde_json::to_vec(&next).unwrap_or_default())?;
        /* Solo si quedó escrito: lo que se ve es lo que hay en el disco. */
        *saved = next;
        Ok(())
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Saved> {
        self.saved.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// `None` si todavía no hay archivo.
fn read(path: &Path) -> CvResult<Option<Saved>> {
    match std::fs::read(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(CvError::from_io(path, &e)),
        Ok(bytes) => Ok(Some(serde_json::from_slice(&bytes).unwrap_or_else(|_| {
            let _ = file::replace(&path.with_file_name("marks.damaged.json"), &bytes);
            Saved::default()
        }))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempRoot;

    #[test]
    fn marks_come_back_after_closing() {
        let root = TempRoot::new("marcas");
        let marks = Marks::open(root.path()).unwrap();
        marks.rate(&["a".into(), "b".into()], 4).unwrap();
        marks.rate(&["b".into()], 0).unwrap();
        marks.rate(&["c".into()], 9).unwrap();
        marks.note_imported(["a".to_string()]).unwrap();

        let again = Marks::open(root.path()).unwrap();
        assert_eq!((again.rating("a"), again.rating("b"), again.rating("c")), (4, 0, MAX_RATING));
        assert!(again.was_imported("a") && !again.was_imported("b"));
    }

    #[test]
    fn turning_adds_up_and_a_full_turn_leaves_nothing() {
        let root = TempRoot::new("marcas");
        let marks = Marks::open(root.path()).unwrap();
        let one = ["a".to_string()];
        marks.turn(&one, 3).unwrap();
        marks.turn(&one, 2).unwrap();
        assert_eq!(Marks::open(root.path()).unwrap().turns("a"), 1);
        marks.turn(&one, 3).unwrap();
        assert_eq!(marks.turns("a"), 0);
        assert!(marks.lock().turns.is_empty());
    }

    #[test]
    fn a_file_from_before_the_turns_still_opens() {
        let root = TempRoot::new("marcas");
        root.file("marks.json", br#"{"ratings":{"a":3},"imported":["a"]}"#);
        let marks = Marks::open(root.path()).unwrap();
        assert_eq!((marks.rating("a"), marks.turns("a")), (3, 0));
    }

    #[test]
    fn two_windows_do_not_erase_each_other() {
        let root = TempRoot::new("marcas");
        let (one, two) = (Marks::open(root.path()).unwrap(), Marks::open(root.path()).unwrap());
        one.rate(&["a".into()], 5).unwrap();
        two.rate(&["b".into()], 2).unwrap();
        let after = Marks::open(root.path()).unwrap();
        assert_eq!((after.rating("a"), after.rating("b")), (5, 2));
    }

    #[test]
    fn a_file_that_cannot_be_read_is_not_started_over() {
        let root = TempRoot::new("marcas");
        std::fs::create_dir(root.path().join("marks.json")).unwrap();
        assert!(Marks::open(root.path()).is_err());
    }

    #[test]
    fn what_could_not_be_saved_is_not_shown_as_saved() {
        let root = TempRoot::new("marcas");
        let marks = Marks::open(root.path()).unwrap();
        std::fs::create_dir(root.path().join("marks.json")).unwrap();
        assert!(marks.rate(&["a".into()], 3).is_err());
        assert_eq!(marks.rating("a"), 0);
    }

    #[test]
    fn a_damaged_file_is_set_aside_not_lost() {
        let root = TempRoot::new("marcas");
        root.file("marks.json", b"{ roto");
        let marks = Marks::open(root.path()).unwrap();
        marks.rate(&["a".into()], 1).unwrap();
        assert_eq!(std::fs::read(root.path().join("marks.damaged.json")).unwrap(), b"{ roto");
        assert_eq!(Marks::open(root.path()).unwrap().rating("a"), 1);
    }
}
