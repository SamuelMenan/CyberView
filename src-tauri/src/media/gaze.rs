//! Qué fotos tiene delante la cuadrícula.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

/// Con esto se acuerda de sobra de lo visto; más sería guardar por guardar.
const MAX_SEEN: usize = 20_000;

#[derive(Default)]
pub struct Gaze {
    now: Mutex<Ranks>,
}

#[derive(Default)]
pub struct Ranks {
    /// Las celdas montadas, por orden de importancia.
    rank: HashMap<PathBuf, usize>,
    /// Todo lo que ha pasado por la cuadrícula.
    seen: HashSet<PathBuf>,
    first: Option<PathBuf>,
    /// Cuántas de las primeras se ven; las demás son las filas de los bordes.
    visible: usize,
    size: u32,
    at: Option<Instant>,
}

impl Gaze {
    /// Las celdas montadas, lo más importante primero, cuántas se ven y a qué
    /// tamaño.
    pub fn look(&self, paths: Vec<PathBuf>, visible: usize, size: u32) {
        let mut now = self.ranks();
        if now.seen.len() > MAX_SEEN {
            now.seen.clear();
        }
        let before = std::mem::take(&mut now.rank);
        now.seen.extend(before.into_keys());
        if let Some(first) = paths.first() {
            now.first = Some(first.clone());
            now.size = size;
        }
        now.rank = paths.into_iter().enumerate().map(|(at, path)| (path, at)).collect();
        now.visible = visible;
        now.at = Some(Instant::now());
    }

    pub fn ranks(&self) -> MutexGuard<'_, Ranks> {
        self.now.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Dónde se quedó mirando y a qué tamaño, si lleva `quiet` sin moverse.
    pub fn resting(&self, quiet: Duration) -> Option<(PathBuf, u32)> {
        let now = self.ranks();
        let still = now.at.is_some_and(|at| at.elapsed() >= quiet);
        now.first.clone().filter(|_| still).map(|first| (first, now.size))
    }
}

impl Ranks {
    /// Cuanto menos, antes. Lo que no es de la cuadrícula va el primero: lo pide
    /// otra pantalla —el visor, la ficha—, y es una foto o dos.
    pub fn of(&self, path: &Path, size: u32) -> usize {
        if size != self.size || self.rank.is_empty() {
            return 0;
        }
        match self.rank.get(path) {
            Some(rank) => rank + 1,
            None if self.seen.contains(path) => usize::MAX,
            None => 0,
        }
    }

    /// Si se está viendo, aquí o en otra pantalla.
    pub fn is_visible(&self, path: &Path, size: u32) -> bool {
        self.of(path, size) <= self.visible
    }

    /// Si lo pidió una celda que ya no está. Con la cuadrícula cerrada nunca:
    /// quien pide entonces es otro.
    pub fn went_by(&self, path: &Path, size: u32) -> bool {
        size == self.size && !self.rank.is_empty() && !self.rank.contains_key(path) && self.seen.contains(path)
    }
}
