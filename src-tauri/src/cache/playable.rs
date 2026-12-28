//! Las copias reproducibles, en disco.
//!
//! Hermana de [`super::store`] y con la misma garantía estructural: la
//! raíz sale del directorio de datos del sistema y el nombre del archivo
//! sale de un hash, así que **ninguna ruta de entrada llega al destino**.
//! Para que esto escribiera en una tarjeta habría que hacer que blake3
//! devolviera una ruta.
//!
//! Lo que cambia respecto a las miniaturas es que aquí no se mueven bytes
//! por memoria: una copia son decenas de megas y quien la va a leer es
//! `cvmedia://`, que ya sabe servir un archivo por rangos. Así que esta
//! caché reparte **rutas**, no `Vec<u8>`.

use std::fs;
use std::path::{Path, PathBuf};

use crate::cache::key::playable_path;
use crate::cache::purge;
use crate::error::{CvError, CvResult};

/// El presupuesto de las copias.
///
/// Mucho mayor que el de las miniaturas —4 GB frente a 512 MB— porque lo
/// que guarda es otra cosa: una miniatura son 20 KB y una copia de un
/// clip de medio minuto, 30 MB. Con este tope caben bastantes más vídeos
/// de los que nadie mira en una sesión.
pub const BUDGET_BYTES: u64 = 4 * 1024 * 1024 * 1024;

pub struct PlayableCache {
    root: PathBuf,
}

impl PlayableCache {
    /// La raíz sale de `app_local_data_dir()`, que da Tauri. Nunca de una
    /// entrada del usuario. **local** y no roaming por el mismo motivo
    /// que las miniaturas, multiplicado por ocho: son gigas.
    pub fn new(app_local_data_dir: &Path) -> Self {
        Self { root: app_local_data_dir.join("cache").join("playable") }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// La copia ya hecha, si está.
    ///
    /// De paso le toca la fecha de acceso, que es lo que ordena la purga:
    /// sin esto, el vídeo que más se mira sería el primero en caer por ser
    /// el más antiguo.
    pub fn find(&self, key: &str) -> Option<PathBuf> {
        let path = playable_path(&self.root, key);
        if !path.is_file() {
            return None;
        }

        purge::touch(&path);
        Some(path)
    }

    /// Dónde escribir mientras se convierte.
    ///
    /// Un `.cvpart` **por trabajo**, y no por vídeo: cancelar una
    /// conversión y pedirla otra vez deja a la vieja terminando de parar
    /// mientras la nueva empieza, y con un solo parcial la vieja se
    /// llevaría por delante el archivo de la nueva al limpiar.
    pub fn reserve(&self, key: &str, job_id: &str) -> CvResult<Reservation> {
        let ready = playable_path(&self.root, key);
        let dir = ready.parent().expect("playable_path siempre tiene padre");
        fs::create_dir_all(dir).map_err(|e| CvError::from_io(dir, &e))?;

        let part = ready.with_extension(format!("{job_id}.cvpart"));
        Ok(Reservation { part, ready })
    }

    /// Deja la caché por debajo del presupuesto, tirando lo más viejo.
    ///
    /// El algoritmo vive en `cache::purge`, compartido con la caché de
    /// miniaturas: es el mismo reparto por dos hex y la misma regla de
    /// último acceso, con otro número. Estaba escrito aquí y solo aquí,
    /// mientras `store.rs` llevaba un comentario diciendo que su purga
    /// "viene después".
    pub fn purge(&self) {
        purge::to_budget(&self.root, BUDGET_BYTES);
    }
}

/// Un hueco en la caché mientras se escribe. **Si no se confirma, se borra
/// solo**: no hay camino de error que pueda olvidarse de limpiar.
pub struct Reservation {
    part: PathBuf,
    ready: PathBuf,
}

impl Reservation {
    pub fn path(&self) -> &Path {
        &self.part
    }

    /// Convierte el `.cvpart` en la copia buena.
    pub fn commit(self) -> CvResult<PathBuf> {
        fs::rename(&self.part, &self.ready).map_err(|e| CvError::from_io(&self.part, &e))?;
        Ok(self.ready.clone())
    }
}

impl Drop for Reservation {
    fn drop(&mut self) {
        // Tras confirmar ya no existe, y no encontrarlo es lo correcto.
        let _ = fs::remove_file(&self.part);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    use crate::test_support::TempRoot;

    const KEY: &str = "ab00000000000000000000000000000000000000000000000000000000000001";

    #[test]
    fn sin_copia_no_hay_ruta() {
        let root = TempRoot::new("playable");
        let cache = PlayableCache::new(root.path());

        assert!(cache.find(KEY).is_none());
    }

    /// El viaje entero: reservar, escribir el `.cvpart`, confirmar.
    #[test]
    fn reservar_y_confirmar_deja_la_copia() {
        let root = TempRoot::new("playable");
        let cache = PlayableCache::new(root.path());

        let reservation = cache.reserve(KEY, "playable-1").unwrap();
        let part = reservation.path().to_path_buf();
        assert_eq!(part.extension().unwrap(), "cvpart");
        fs::write(&part, b"no es un mp4 pero pesa").unwrap();

        let final_path = reservation.commit().unwrap();
        assert_eq!(final_path.extension().unwrap(), "mp4");
        assert!(!part.exists(), "el parcial tiene que desaparecer");
        assert_eq!(cache.find(KEY).as_deref(), Some(final_path.as_path()));
    }

    /// Una conversión cortada no deja nada que se pueda servir.
    #[test]
    fn descartar_borra_el_parcial() {
        let root = TempRoot::new("playable");
        let cache = PlayableCache::new(root.path());

        let reservation = cache.reserve(KEY, "playable-1").unwrap();
        let part = reservation.path().to_path_buf();
        fs::write(&part, b"a medias").unwrap();
        drop(reservation);

        assert!(!part.exists());
        assert!(cache.find(KEY).is_none());
    }

    /// M6 de la auditoría: la conversión cancelada no borra la nueva.
    #[test]
    fn dos_trabajos_del_mismo_video_no_comparten_parcial() {
        let root = TempRoot::new("playable");
        let cache = PlayableCache::new(root.path());

        let old = cache.reserve(KEY, "playable-1").unwrap();
        let new = cache.reserve(KEY, "playable-2").unwrap();
        fs::write(old.path(), b"vieja").unwrap();
        fs::write(new.path(), b"nueva").unwrap();
        drop(old);

        assert_eq!(fs::read(new.commit().unwrap()).unwrap(), b"nueva");
    }

    /// Por debajo del presupuesto no se toca nada.
    #[test]
    fn la_purga_no_toca_lo_que_cabe() {
        let root = TempRoot::new("playable");
        let cache = PlayableCache::new(root.path());

        let reservation = cache.reserve(KEY, "playable-1").unwrap();
        fs::write(reservation.path(), b"pequeno").unwrap();
        let path = reservation.commit().unwrap();

        cache.purge();

        assert!(path.is_file(), "cabe de sobra, no se borra");
    }
}
