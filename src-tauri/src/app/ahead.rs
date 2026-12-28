//! Hacer las miniaturas que faltan mientras nadie pide nada.
//!
//! De la foto original y a la caché del PC, como cualquier otra: al llegar a
//! ellas, y la próxima vez que se conecte la tarjeta, ya están.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, Once, PoisonError};
use std::time::Duration;

use tauri::{AppHandle, Manager};

use crate::app::local_data_dir;
use crate::cache::store::{ThumbCache, BUDGET_BYTES};
use crate::media::cascade::{self, Source, ThumbRequest};
use crate::media::formats::{self, MediaKind};
use crate::media::source::Turn;
use crate::media::thumbnail::Shape;
use crate::state::AppState;

/// Cuánto hay que estar quieto para empezar.
const QUIET: Duration = Duration::from_millis(900);
/// Cada cuánto se mira si ya se puede.
const LOOK_EVERY: Duration = Duration::from_millis(250);
/// Media caché como mucho: lo que se adelanta no debe echar a lo que se ha visto.
const MAX_BYTES: u64 = BUDGET_BYTES / 2;

/// Las fotos de la carpeta abierta, por el orden en que se encontraron.
#[derive(Default)]
pub struct Ahead {
    photos: Mutex<Arc<Vec<PathBuf>>>,
    started: Once,
}

impl Ahead {
    pub fn set<'a>(&self, found: impl Iterator<Item = &'a PathBuf>) {
        let photos = found.filter(|path| formats::kind_for_path(path) == MediaKind::Image).cloned().collect();
        *self.photos.lock().unwrap_or_else(PoisonError::into_inner) = Arc::new(photos);
    }

    fn photos(&self) -> Arc<Vec<PathBuf>> {
        Arc::clone(&self.photos.lock().unwrap_or_else(PoisonError::into_inner))
    }

    /// La primera vez que se mira la cuadrícula. Antes no hay a qué tamaño.
    pub fn start(&self, app: &AppHandle) {
        self.started.call_once(|| {
            let app = app.clone();
            std::thread::spawn(move || run(&app));
        });
    }
}

/// Lo que ya se ha mirado de una carpeta a un tamaño.
struct Round {
    photos: Arc<Vec<PathBuf>>,
    size: u32,
    done: Vec<bool>,
    left: usize,
    bytes: u64,
}

impl Round {
    fn new(photos: Arc<Vec<PathBuf>>, size: u32) -> Self {
        Self { done: vec![false; photos.len()], left: photos.len(), photos, size, bytes: 0 }
    }

    /// La más cercana a lo que se ve de las que faltan.
    fn next(&mut self, near: &Path) -> Option<PathBuf> {
        if self.left == 0 || self.bytes >= MAX_BYTES {
            return None;
        }
        let from = self.photos.iter().position(|path| path == near).unwrap_or(0);
        let at = (0..self.photos.len())
            .flat_map(|far| [from.checked_add(far), from.checked_sub(far)])
            .flatten()
            .find(|&at| self.done.get(at) == Some(&false))?;
        self.done[at] = true;
        self.left -= 1;
        Some(self.photos[at].clone())
    }
}

fn run(app: &AppHandle) {
    let Ok(folder) = local_data_dir(app) else { return };
    let cache = ThumbCache::new(&folder);
    let state = app.state::<AppState>();
    let mut round = Round::new(Arc::default(), 0);
    loop {
        let photos = state.ahead.photos();
        let free = !state.imports.busy() && state.desk().is_idle();
        let next = state.desk().gaze().resting(QUIET).filter(|_| free).and_then(|(near, size)| {
            if round.size != size || !Arc::ptr_eq(&round.photos, &photos) {
                round = Round::new(photos, size);
            }
            round.next(&near)
        });
        let Some(path) = next else {
            std::thread::sleep(LOOK_EVERY);
            continue;
        };
        let request = ThumbRequest { path, target: round.size, shape: Shape::Whole, source: Source::Full };
        if cascade::is_ready(&cache, &request) {
            continue;
        }
        /* Una foto imposible no para el resto. */
        let made = std::panic::catch_unwind(|| cascade::serve(&cache, &request, Turn::Ahead));
        if let Ok(Ok(bytes)) = made {
            round.bytes += bytes.len() as u64;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_goes_outwards_from_what_is_on_screen() {
        let photos: Vec<PathBuf> = (0..5).map(|n| PathBuf::from(format!("{n}.jpg"))).collect();
        let mut round = Round::new(Arc::new(photos), 300);
        let mut next = |near: &str| round.next(Path::new(near)).map(|path| path.display().to_string());
        assert_eq!(next("3.jpg").unwrap(), "3.jpg");
        assert_eq!(next("3.jpg").unwrap(), "4.jpg");
        assert_eq!(next("3.jpg").unwrap(), "2.jpg");
        assert_eq!(next("0.jpg").unwrap(), "0.jpg", "se ha movido");
        assert_eq!(next("no está").unwrap(), "1.jpg");
        assert_eq!(next("3.jpg"), None);
    }

    #[test]
    fn videos_are_not_made_ahead() {
        let ahead = Ahead::default();
        ahead.set(["a.jpg", "b.mp4", "c.JPG"].map(PathBuf::from).iter());
        assert_eq!(*ahead.photos(), ["a.jpg", "c.JPG"].map(PathBuf::from));
    }
}
