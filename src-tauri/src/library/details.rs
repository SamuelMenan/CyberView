//! Los datos de cada archivo —fecha real, tamaño, cámara, duración—, para
//! ordenar y agrupar. Leerlos abre cada archivo de la tarjeta, así que se
//! recuerdan: la segunda vez que se pone, salen al instante.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::error::CvResult;
use crate::filesystem::scanner::MediaItem;
use crate::library::{file, identity};
use crate::media::formats::MediaKind;
use crate::media::source::{self, Turn};
use crate::metadata::{exif, video};

/// En una tarjeta leen de uno en uno y detrás de las miniaturas (`media::source`).
const READERS: usize = 3;

/// Cada cuánto se avisa. Un aviso por archivo ahogaría a la interfaz.
const REPORT_EVERY: Duration = Duration::from_millis(400);

/// Sube esto cuando cambie lo que se guarda.
const VERSION: u32 = 1;

/// A partir de aquí se olvida lo que no sea de la carpeta abierta.
const MAX_REMEMBERED: usize = 60_000;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Details {
    /// Solo la fecha de la propia foto; si no trae, `None`.
    pub taken_at: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub camera: Option<String>,
    /// En segundos. Solo vídeo.
    pub duration: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemDetails {
    pub id: String,
    pub taken_at: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub camera: Option<String>,
    pub duration: Option<f64>,
}

impl ItemDetails {
    pub fn new(id: String, details: Details) -> Self {
        let Details { taken_at, width, height, camera, duration } = details;
        Self { id, taken_at, width, height, camera, duration }
    }
}

#[derive(Default, Serialize, Deserialize)]
struct Remembered {
    version: u32,
    files: HashMap<String, Details>,
}

pub struct Index {
    path: PathBuf,
    remembered: Remembered,
    changed: bool,
}

impl Index {
    pub fn open(folder: &Path) -> Self {
        let path = folder.join("details.json");
        let remembered = std::fs::read(&path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Remembered>(&bytes).ok())
            .filter(|found| found.version == VERSION)
            .unwrap_or_default();
        Self { path, remembered, changed: false }
    }

    /// Lee lo que falte y lo va contando por tandas. Primero lo ya sabido.
    pub fn read_all(&mut self, items: &[MediaItem], cancel: &AtomicBool, report: &mut dyn FnMut(Vec<ItemDetails>)) {
        let keyed: Vec<(String, &MediaItem)> = items
            .iter()
            .map(|item| (identity::key(&item.file_name, item.size, item.modified), item))
            .collect();
        let (known, missing): (Vec<_>, Vec<_>) =
            keyed.into_iter().partition(|(key, _)| self.remembered.files.contains_key(key));
        if !known.is_empty() {
            report(known.iter().map(|(key, item)| ItemDetails::new(item.id.clone(), self.remembered.files[key].clone())).collect());
        }
        if self.remembered.files.len() + missing.len() > MAX_REMEMBERED {
            let mut kept = HashMap::with_capacity(known.len());
            for (key, _) in &known {
                if let Some(details) = self.remembered.files.remove(key) {
                    kept.insert(key.clone(), details);
                }
            }
            self.remembered.files = kept;
        }

        let next = AtomicUsize::new(0);
        let (send, receive) = mpsc::channel();
        std::thread::scope(|scope| {
            for _ in 0..READERS.min(missing.len()) {
                let (send, next, missing) = (send.clone(), &next, &missing);
                scope.spawn(move || {
                    while let Some((key, item)) = missing.get(next.fetch_add(1, Ordering::Relaxed)) {
                        if cancel.load(Ordering::Relaxed) || send.send((key, item, read(item))).is_err() {
                            break;
                        }
                    }
                });
            }
            drop(send);

            let mut batch = Vec::new();
            let mut last = Instant::now();
            for (key, item, details) in receive {
                /* `None`: la tarjeta salió a medias. Recordarlo dejaría el
                 * archivo sin fecha para siempre. */
                if let Some(details) = details {
                    batch.push(ItemDetails::new(item.id.clone(), details.clone()));
                    self.remembered.files.insert(key.clone(), details);
                    self.changed = true;
                }
                if last.elapsed() >= REPORT_EVERY && !batch.is_empty() {
                    report(std::mem::take(&mut batch));
                    last = Instant::now();
                }
            }
            if !batch.is_empty() {
                report(batch);
            }
        });
    }

    pub fn save(&mut self) -> CvResult<()> {
        if !std::mem::take(&mut self.changed) {
            return Ok(());
        }
        self.remembered.version = VERSION;
        file::replace(&self.path, &serde_json::to_vec(&self.remembered).unwrap_or_default())
    }
}

fn read(item: &MediaItem) -> Option<Details> {
    std::fs::metadata(&item.path).ok()?;
    Some(match item.kind {
        MediaKind::Video => {
            let _place = source::wait_for(&item.path, Turn::Details);
            let video = video::read(&item.path);
            Details { width: video.width, height: video.height, duration: video.duration, ..Details::default() }
        }
        _ => exif::brief(&item.path),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::{jpeg_of, TempRoot};

    fn item(root: &TempRoot, name: &str) -> MediaItem {
        let bytes = jpeg_of(64, 48);
        let path = root.file(name, &bytes);
        MediaItem {
            id: name.into(), path, file_name: name.into(), size: bytes.len() as u64,
            modified: Some(1000), kind: MediaKind::Image, rating: 0, turns: 0, imported: false,
        }
    }

    #[test]
    fn what_was_read_once_is_not_read_again() {
        let root = TempRoot::new("indice");
        let items: Vec<_> = (0..9).map(|n| item(&root, &format!("DSC{n}.JPG"))).collect();
        let never = AtomicBool::new(false);

        let mut seen = Vec::new();
        let mut index = Index::open(root.path());
        index.read_all(&items, &never, &mut |batch| seen.extend(batch));
        index.save().unwrap();
        assert_eq!(seen.len(), 9);
        assert!(seen.iter().all(|found| (found.width, found.height) == (Some(64), Some(48))));

        /* Sin los archivos: solo puede salir de lo recordado. */
        for item in &items {
            std::fs::remove_file(&item.path).unwrap();
        }
        let mut again = Vec::new();
        Index::open(root.path()).read_all(&items, &never, &mut |batch| again.extend(batch));
        assert_eq!(again.len(), 9);
    }

    #[test]
    fn a_card_pulled_half_way_is_not_remembered_as_empty() {
        let root = TempRoot::new("indice");
        let gone = item(&root, "DSC1.JPG");
        std::fs::remove_file(&gone.path).unwrap();
        let mut index = Index::open(root.path());
        index.read_all(&[gone], &AtomicBool::new(false), &mut |_| panic!("no hay nada que contar"));
        assert!(index.remembered.files.is_empty());
    }
}
