//! Las estrellas y el historial de importaciones.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use serde::{Deserialize, Serialize};

use crate::error::CvResult;
use crate::library::file;

pub const MAX_RATING: u8 = 5;

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    ratings: HashMap<String, u8>,
    imported: HashSet<String>,
}

pub struct Marks {
    path: PathBuf,
    saved: Mutex<Saved>,
}

impl Marks {
    /// Un archivo dañado no impide arrancar, pero tampoco se pierde: se aparta
    /// con otro nombre antes de empezar uno nuevo.
    pub fn open(folder: &Path) -> Self {
        let path = folder.join("marks.json");
        let saved = match std::fs::read(&path) {
            Err(_) => Saved::default(),
            Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_else(|_| {
                let _ = file::replace(&folder.join("marks.damaged.json"), &bytes);
                Saved::default()
            }),
        };
        Self { path, saved: Mutex::new(saved) }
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

    pub fn note_imported(&self, keys: impl IntoIterator<Item = String>) -> CvResult<()> {
        self.change(|saved| saved.imported.extend(keys))
    }

    fn change(&self, edit: impl FnOnce(&mut Saved)) -> CvResult<()> {
        let mut saved = self.lock();
        edit(&mut saved);
        file::replace(&self.path, &serde_json::to_vec(&*saved).unwrap_or_default())
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Saved> {
        self.saved.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempRoot;

    #[test]
    fn marks_come_back_after_closing() {
        let root = TempRoot::new("marcas");
        let marks = Marks::open(root.path());
        marks.rate(&["a".into(), "b".into()], 4).unwrap();
        marks.rate(&["b".into()], 0).unwrap();
        marks.rate(&["c".into()], 9).unwrap();
        marks.note_imported(["a".to_string()]).unwrap();

        let again = Marks::open(root.path());
        assert_eq!((again.rating("a"), again.rating("b"), again.rating("c")), (4, 0, MAX_RATING));
        assert!(again.was_imported("a") && !again.was_imported("b"));
    }

    #[test]
    fn a_damaged_file_is_set_aside_not_lost() {
        let root = TempRoot::new("marcas");
        root.file("marks.json", b"{ roto");
        let marks = Marks::open(root.path());
        marks.rate(&["a".into()], 1).unwrap();
        assert_eq!(std::fs::read(root.path().join("marks.damaged.json")).unwrap(), b"{ roto");
        assert_eq!(Marks::open(root.path()).rating("a"), 1);
    }
}
