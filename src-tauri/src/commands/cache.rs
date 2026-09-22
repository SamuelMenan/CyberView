//! El barrido de arranque, y lo que Tools → Cache necesita saber.
//!
//! `PLAN.md` §8 pide un task de arranque con 5 segundos de retardo que
//! deje la caché por debajo de su presupuesto. §10 pide además que los
//! `.cvpart` huérfanos de una importación interrumpida se limpien al
//! arrancar. Ninguna de las dos existía: la purga estaba escrita solo
//! para la caché de vídeo y no la llamaba nadie al abrir, y
//! `discard_partial` solo se usaba sobre el archivo que acababa de
//! fallar.
//!
//! # Los 5 segundos
//!
//! No son prudencia, son reparto. Abrir el programa es el momento en que
//! más cosas compiten: la ventana se dibuja, el WebView arranca, el
//! sondeo de unidades hace su primera lectura. Recorrer dos cachés
//! enteras justo ahí se nota en lo único que el usuario está mirando.
//! Cinco segundos después ya no hay nadie esperando.
//!
//! # Y en un hilo propio
//!
//! Mismo motivo que el sondeo de unidades: dormir en asíncrono pide
//! `tokio` por su nombre, y recorrer miles de archivos es trabajo
//! bloqueante que no debe ocupar el pool que decodifica miniaturas.

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::cache::playable::PlayableCache;
use crate::cache::store::ThumbCache;
use crate::error::{CvError, CvResult};
use crate::import::copier;

/// `PLAN.md` §8.
const STARTUP_DELAY: Duration = Duration::from_secs(5);

/// Lo que ocupa cada caché. Para Tools → Cache.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CacheReport {
    pub thumbs: u64,
    pub thumbs_budget: u64,
}

#[tauri::command]
pub fn cache_report(app: AppHandle) -> CvResult<CacheReport> {
    let root = local_data_dir(&app)?;

    Ok(CacheReport {
        thumbs: ThumbCache::new(&root).size_on_disk(),
        thumbs_budget: crate::cache::store::BUDGET_BYTES,
    })
}

/// Vacía la caché de miniaturas. El botón de Tools → Cache.
///
/// Solo la de miniaturas: son regenerables en milisegundos y es lo que
/// crece sin que nadie lo pida. Las copias reproducibles cuestan minutos
/// de conversión y tienen su propio presupuesto.
#[tauri::command]
pub fn clear_thumb_cache(app: AppHandle) -> CvResult<()> {
    ThumbCache::new(&local_data_dir(&app)?).clear();
    Ok(())
}

/// Arranca el barrido. Se llama una vez, desde el `setup` de `lib.rs`.
pub fn sweep_on_startup(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(STARTUP_DELAY);

        let Ok(root) = local_data_dir(&app) else {
            return;
        };

        ThumbCache::new(&root).purge();

        /* La de vídeo llevaba en su comentario que se purgaba "al
         * arrancar y después de cada copia nueva", y lo segundo era
         * verdad y lo primero no: nadie la llamaba al abrir. */
        PlayableCache::new(&root).purge();

        sweep_partials(&root);
    });
}

/// Borra los `.cvpart` que quedaron de una importación interrumpida.
///
/// `PLAN.md` §10 lo promete —"los `.cvpart` huérfanos se limpian al
/// arrancar"— y no ocurría. Sin esto, sacar la tarjeta a media copia deja
/// basura en la carpeta de destino del usuario para siempre.
///
/// # Dónde se busca, y dónde NO
///
/// Solo bajo los datos locales de la aplicación. La carpeta de destino
/// del usuario **no se barre**, y esa es la decisión importante: es una
/// carpeta suya, puede tener cualquier cosa dentro, y un borrado
/// recursivo por extensión sobre ella es exactamente la clase de código
/// que la invariante de CLAUDE.md existe para que no exista. Los
/// parciales del destino los limpia `copy_file` cuando falla, que es
/// quien sabe a ciencia cierta que los escribió él.
///
/// El borrado lo hace `copier::discard_partial`, el único borrado del
/// programa, que se niega a tocar nada que no acabe en `.cvpart`.
fn sweep_partials(root: &Path) {
    let cache = root.join("cache");

    for entry in walkdir::WalkDir::new(&cache)
        .max_depth(3)
        .into_iter()
        .filter_map(Result::ok)
    {
        if entry.file_type().is_file() {
            copier::discard_partial(entry.path());
        }
    }
}

fn local_data_dir(app: &AppHandle) -> CvResult<PathBuf> {
    app.path().app_local_data_dir().map_err(|_| CvError::Unexpected {
        detail: Some("no hay carpeta de datos local en este sistema".into()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicUsize, Ordering};

    struct TempRoot(PathBuf);

    impl TempRoot {
        fn new() -> Self {
            static N: AtomicUsize = AtomicUsize::new(0);
            let dir = std::env::temp_dir().join(format!(
                "cyberview-sweep-{}-{}",
                std::process::id(),
                N.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }

        fn file(&self, rel: &str) -> PathBuf {
            let path = self.0.join(rel);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, b"x").unwrap();
            path
        }
    }

    impl Drop for TempRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn an_orphan_partial_is_swept() {
        let fx = TempRoot::new();
        let partial = fx.file("cache/playable/ab/abcd.cvpart");

        sweep_partials(&fx.0);

        assert!(!partial.exists());
    }

    /// Lo único que importa de verdad aquí: que no se lleve por delante
    /// nada que no sea un parcial propio. La guarda la pone
    /// `copier::discard_partial`, y esto comprueba que sigue en pie desde
    /// el otro lado.
    #[test]
    fn nothing_that_is_not_a_partial_is_touched() {
        let fx = TempRoot::new();
        let thumb = fx.file("cache/thumbs/ab/abcd.jpg");
        let copy = fx.file("cache/playable/cd/cdef.mp4");
        let photo = fx.file("cache/thumbs/ab/DSC01234.JPG");

        sweep_partials(&fx.0);

        assert!(thumb.exists());
        assert!(copy.exists());
        assert!(photo.exists());
    }

    /// El barrido mira bajo `cache/` y nada más. La carpeta de destino
    /// del usuario no se toca ni aunque cuelgue de la misma raíz: un
    /// borrado recursivo por extensión sobre una carpeta suya es
    /// justamente lo que la invariante de CLAUDE.md impide.
    #[test]
    fn it_only_looks_under_the_cache() {
        let fx = TempRoot::new();
        let outside = fx.file("Pictures/CyberView/2012/DSC01234.JPG.cvpart");

        sweep_partials(&fx.0);

        assert!(outside.exists(), "barrió fuera de cache/");
    }

    #[test]
    fn a_cache_that_does_not_exist_yet_is_not_an_error() {
        let fx = TempRoot::new();
        sweep_partials(&fx.0);
    }
}
