//! Quién hace cada miniatura y en qué orden.
//!
//! Son tres trabajos distintos y ninguno debe esperar por otro: mirar si ya
//! está hecha, leer la foto y abrirla. Con todo en la misma cola, una hecha
//! ayer esperaba detrás de seis lecturas de la tarjeta.

use std::path::PathBuf;
use std::sync::Arc;

use crate::cache::store::ThumbCache;
use crate::error::CvResult;
use crate::media::cascade::{self, Lookup, Source, ThumbRequest};
use crate::media::gaze::Gaze;
use crate::media::pool::{default_workers, ThumbPool};
use crate::media::source::{self, Turn};
use crate::media::thumbnail::MAX_THUMB;

/// `None`: no hay nada que enseñar, y no es un fallo.
pub type Reply = Box<dyn FnOnce(CvResult<Option<Vec<u8>>>) + Send>;

const LOOKERS: usize = 4;
/// Uno lee mientras el otro prepara lo que acaba de leer.
const GLIMPSERS: usize = 2;
/// La tarjeta se lee de una en una: ver [`source`].
const CARD_READERS: usize = 1;
const DISK_READERS: usize = 4;

pub struct Desk {
    gaze: Arc<Gaze>,
    lookers: ThumbPool,
    glimpsers: ThumbPool,
    /// Solo para el visor. Los de la cuadrícula pueden estar todos esperando su
    /// turno de lectura detrás de la propia foto que se acaba de abrir.
    viewer: ThumbPool,
    card: ThumbPool,
    disk: ThumbPool,
    openers: ThumbPool,
}

impl Desk {
    pub fn new() -> Arc<Self> {
        let gaze = Arc::new(Gaze::default());
        let pool = |workers| ThumbPool::new(workers, Arc::clone(&gaze));
        let card = pool(CARD_READERS);
        Arc::new(Self {
            lookers: pool(LOOKERS),
            glimpsers: ThumbPool::behind(&card, GLIMPSERS),
            viewer: pool(1),
            card,
            disk: pool(DISK_READERS),
            openers: pool(default_workers()),
            gaze,
        })
    }

    pub fn gaze(&self) -> &Gaze {
        &self.gaze
    }

    /// La cuadrícula dice qué tiene delante.
    pub fn look(&self, paths: Vec<PathBuf>, visible: usize, size: u32) {
        self.gaze.look(paths, visible, size);
        for pool in [&self.lookers, &self.glimpsers, &self.card, &self.disk] {
            pool.sweep();
        }
    }

    pub fn is_idle(&self) -> bool {
        [&self.lookers, &self.glimpsers, &self.viewer, &self.card, &self.disk, &self.openers].iter().all(|pool| pool.is_idle())
    }

    /// Vuelve en el acto; `reply` llega cuando esté, y llega siempre.
    pub fn serve(self: &Arc<Self>, cache: ThumbCache, request: ThumbRequest, reply: Reply) {
        let (path, target, source) = (request.path.clone(), request.target, request.source);
        if source != Source::Full {
            let job = move |needed: bool| {
                reply(if needed { cascade::glimpse(&cache, &request) } else { Ok(None) });
            };
            return match source {
                _ if target == MAX_THUMB => self.viewer.submit(path, target, job),
                Source::Preview => self.glimpsers.submit_first(path, target, job),
                _ => self.glimpsers.submit(path, target, job),
            };
        }
        let desk = Arc::clone(self);
        self.lookers.submit(path, target, move |needed| {
            if !needed {
                return reply(Ok(None));
            }
            match cascade::look_up(&cache, &request) {
                Ok(Lookup::Ready(bytes)) => reply(Ok(Some(bytes))),
                Ok(Lookup::Missing(key)) => desk.read(cache, request, key, reply),
                Err(error) => reply(Err(error)),
            }
        });
    }

    fn read(self: &Arc<Self>, cache: ThumbCache, request: ThumbRequest, key: String, reply: Reply) {
        let readers = if source::is_card(&request.path) { &self.card } else { &self.disk };
        let desk = Arc::clone(self);
        readers.submit(request.path.clone(), request.target, move |needed| {
            if !needed {
                return reply(Ok(None));
            }
            /* Leer va mucho más deprisa que abrir cuando la foto ya está en
             * memoria: sin tope se amontonarían cientos enteras. */
            desk.openers.wait_for_room();
            let read = cascade::read(&request, Turn::Thumb);
            let (path, target) = (request.path.clone(), request.target);
            desk.openers.submit(path, target, move |_| {
                reply(read.and_then(|raw| cascade::finish(&cache, &key, &request, raw)).map(Some));
            });
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::media::thumbnail::{self, Shape};
    use crate::test_support::{jpeg_of, TempRoot};
    use std::sync::mpsc;
    use std::time::Duration;

    fn ask(desk: &Arc<Desk>, root: &TempRoot, path: &std::path::Path, source: Source) -> CvResult<Option<Vec<u8>>> {
        let (tx, rx) = mpsc::channel();
        let request = ThumbRequest { path: path.into(), target: 300, shape: Shape::Whole, source };
        desk.serve(ThumbCache::new(root.path()), request, Box::new(move |answer| tx.send(answer).unwrap()));
        rx.recv_timeout(Duration::from_secs(20)).expect("sin respuesta")
    }

    /// La garantía de calidad: por el camino rápido sale lo mismo, byte a byte,
    /// que abriendo la original; y lo provisional no se queda nunca guardado.
    #[test]
    fn the_final_thumbnail_is_always_the_one_made_from_the_photo() {
        let root = TempRoot::new("mesa");
        let photo = thumbnail::with_copy(&jpeg_of(1600, 1200), &jpeg_of(640, 480), 0x4001_0002);
        let path = root.file("DSC1.JPG", &photo);
        let desk = Desk::new();

        let passing = ask(&desk, &root, &path, Source::Copy).unwrap();
        let wanted = thumbnail::generate(&photo, &path, 300, Shape::Whole).unwrap();
        for _ in 0..2 {
            assert!(ask(&desk, &root, &path, Source::Full).unwrap().unwrap() == wanted);
        }
        if let Some(passing) = passing {
            assert!(passing != wanted);
        }
        assert_eq!(ask(&desk, &root, &path, Source::Copy).unwrap(), None, "ya está la buena");
    }

    #[test]
    fn a_missing_photo_is_an_error_and_not_a_wait() {
        let root = TempRoot::new("mesa");
        let desk = Desk::new();
        for source in [Source::Full, Source::Preview] {
            assert!(ask(&desk, &root, &root.path().join("no.jpg"), source).is_err());
        }
    }
}
