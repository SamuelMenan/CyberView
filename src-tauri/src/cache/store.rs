//! La caché de miniaturas en disco.
//!
//! # El único sitio de producción que escribe
//!
//! El invariante de CLAUDE.md dice que la tarjeta es de solo lectura. Esa
//! garantía sigue intacta, y aquí es **estructural**, no una promesa:
//!
//! - [`ThumbCache`] se construye desde el directorio de datos del sistema
//!   (`%LOCALAPPDATA%\…\cache\thumbs`) y guarda esa raíz. No hay ningún
//!   constructor que acepte una ruta arbitraria fuera de los tests.
//! - Escribe en `root/<2 hex>/<64 hex>.jpg`. El nombre sale de un hash,
//!   así que **ninguna ruta de entrada llega al destino**: no existe la
//!   concatenación que podría hacer que una ruta de origen acabe siendo
//!   una ruta de escritura.
//! - De la ruta original solo se leen bytes, y eso ocurre en
//!   `media::thumbnail`, no aquí.
//!
//! Dicho de otro modo: para que esto escribiera en una tarjeta habría que
//! hacer que blake3 devolviera una ruta.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::cache::key::cache_path;
use crate::error::{CvError, CvResult};

/// El presupuesto de `PLAN.md` §8. Todavía no se purga: la purga es un
/// task de arranque que viene después. La constante vive aquí para que
/// cuando llegue no se invente otro número.
pub const BUDGET_BYTES: u64 = 512 * 1024 * 1024;

pub struct ThumbCache {
    root: PathBuf,
}

impl ThumbCache {
    /// La raíz sale de `app_local_data_dir()`, que da Tauri. Nunca de una
    /// entrada del usuario.
    ///
    /// El nombre del parámetro dice **local** a propósito: con
    /// `app_data_dir()` esto cae en `AppData\Roaming`, que en un equipo
    /// de dominio se sincroniza contra el servidor al iniciar sesión. Son
    /// hasta 512 MB de miniaturas regenerables viajando por la red por
    /// nada, y el fallo no se nota en una máquina suelta.
    pub fn new(app_local_data_dir: &Path) -> Self {
        Self { root: app_local_data_dir.join("cache").join("thumbs") }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Los bytes cacheados, o `None` si no están.
    ///
    /// Un fallo de lectura que no sea "no existe" también devuelve `None`
    /// en vez de error: una caché ilegible es una caché vacía, y eso se
    /// arregla regenerando, no molestando al usuario.
    pub fn get(&self, key: &str) -> Option<Vec<u8>> {
        fs::read(cache_path(&self.root, key)).ok()
    }

    /// Guarda unos bytes bajo su clave.
    ///
    /// Escritura atómica: primero a `.cvpart`, después `rename`. Sin eso,
    /// cerrar la aplicación a media escritura deja un JPEG truncado en la
    /// caché, y como la clave seguiría existiendo se serviría roto para
    /// siempre. Es la misma regla que la copia de importación.
    pub fn put(&self, key: &str, bytes: &[u8]) -> CvResult<()> {
        let final_path = cache_path(&self.root, key);
        let dir = final_path.parent().expect("cache_path siempre tiene padre");

        fs::create_dir_all(dir).map_err(|e| CvError::from_io(dir, &e))?;

        let partial = final_path.with_extension("cvpart");
        write_then_rename(&partial, &final_path, bytes)
            .map_err(|e| CvError::from_io(&final_path, &e))
    }

    /// Lo que ocupa la caché. Lo usará la purga y Tools → Cache.
    pub fn size_on_disk(&self) -> u64 {
        walkdir::WalkDir::new(&self.root)
            .into_iter()
            .filter_map(Result::ok)
            .filter(|e| e.file_type().is_file())
            .filter_map(|e| e.metadata().ok())
            .map(|m| m.len())
            .sum()
    }
}

fn write_then_rename(partial: &Path, final_path: &Path, bytes: &[u8]) -> io::Result<()> {
    fs::write(partial, bytes)?;
    match fs::rename(partial, final_path) {
        Ok(()) => Ok(()),
        Err(err) => {
            // Si el rename falla, el parcial no se queda tirado ocupando
            // sitio con un nombre que nadie va a volver a calcular.
            let _ = fs::remove_file(partial);
            Err(err)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cache::key::cache_key;
    use std::sync::atomic::{AtomicUsize, Ordering};

    struct TempRoot(PathBuf);

    impl TempRoot {
        fn new() -> Self {
            static N: AtomicUsize = AtomicUsize::new(0);
            let dir = std::env::temp_dir().join(format!(
                "cyberview-cache-{}-{}",
                std::process::id(),
                N.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
    }

    impl Drop for TempRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn key_for(name: &str) -> String {
        cache_key(Path::new(name), 1700, 2048, 256, false)
    }

    #[test]
    fn a_miss_is_none_not_an_error() {
        let tmp = TempRoot::new();
        let cache = ThumbCache::new(&tmp.0);

        assert!(cache.get(&key_for("nunca-guardado")).is_none());
    }

    #[test]
    fn what_goes_in_comes_out() {
        let tmp = TempRoot::new();
        let cache = ThumbCache::new(&tmp.0);
        let key = key_for(r"E:\DCIM\DSC01234.JPG");

        cache.put(&key, b"unos bytes jpeg").unwrap();

        assert_eq!(cache.get(&key).unwrap(), b"unos bytes jpeg");
    }

    /// La caché se crea sola. Es la primera ejecución del programa.
    #[test]
    fn the_shard_directory_is_created_on_demand() {
        let tmp = TempRoot::new();
        let cache = ThumbCache::new(&tmp.0);
        assert!(!cache.root().exists(), "todavía no existe nada");

        let key = key_for(r"E:\DCIM\DSC01234.JPG");
        cache.put(&key, b"x").unwrap();

        assert!(cache_path(cache.root(), &key).exists());
    }

    /// Sin escritura atómica, cerrar a media escritura dejaría un JPEG
    /// truncado bajo una clave válida y se serviría roto para siempre.
    #[test]
    fn writing_leaves_no_partial_behind() {
        let tmp = TempRoot::new();
        let cache = ThumbCache::new(&tmp.0);
        let key = key_for(r"E:\DCIM\DSC01234.JPG");

        cache.put(&key, b"x").unwrap();

        let leftovers: Vec<_> = walkdir::WalkDir::new(cache.root())
            .into_iter()
            .filter_map(Result::ok)
            .filter(|e| e.path().extension().is_some_and(|x| x == "cvpart"))
            .collect();

        assert!(leftovers.is_empty(), "quedó un .cvpart");
    }

    /// La garantía del módulo: el destino sale del hash, así que la ruta
    /// de origen no aparece por ninguna parte de la ruta de escritura.
    #[test]
    fn the_source_path_never_reaches_the_destination() {
        let tmp = TempRoot::new();
        let cache = ThumbCache::new(&tmp.0);
        let source = r"E:\DCIM\100MSDCF\DSC01234.JPG";
        let key = key_for(source);

        let written = cache_path(cache.root(), &key);
        let as_text = written.to_string_lossy();

        assert!(written.starts_with(cache.root()), "fuera de la raíz de caché");
        assert!(!as_text.contains("DCIM"));
        assert!(!as_text.contains("DSC01234"));
        assert!(!as_text.contains("E:"));
    }

    #[test]
    fn size_on_disk_adds_up_and_is_zero_when_empty() {
        let tmp = TempRoot::new();
        let cache = ThumbCache::new(&tmp.0);
        assert_eq!(cache.size_on_disk(), 0);

        cache.put(&key_for("a"), &[0u8; 100]).unwrap();
        cache.put(&key_for("b"), &[0u8; 50]).unwrap();

        assert_eq!(cache.size_on_disk(), 150);
    }

    #[test]
    fn overwriting_a_key_replaces_it() {
        let tmp = TempRoot::new();
        let cache = ThumbCache::new(&tmp.0);
        let key = key_for("a");

        cache.put(&key, b"viejo").unwrap();
        cache.put(&key, b"nuevo").unwrap();

        assert_eq!(cache.get(&key).unwrap(), b"nuevo");
    }
}
