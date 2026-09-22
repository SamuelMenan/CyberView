//! Dejar una caché por debajo de su presupuesto. `PLAN.md` §8.
//!
//! Lo comparten las dos cachés del programa, que tienen el mismo reparto
//! por dos hex y presupuestos muy distintos: 512 MB de miniaturas y 4 GB
//! de copias reproducibles. El algoritmo es uno; el número, de cada cual.
//!
//! Estaba escrito solo para la de vídeo, y la de miniaturas llevaba desde
//! el principio un comentario diciendo que su purga "viene después".
//! Copiarlo habría sido tener dos sitios donde arreglar el mismo fallo.
//!
//! # "Más viejo" es por último acceso, no por creación
//!
//! Lo que interesa conservar es lo que se mira, no lo que se generó
//! antes. Una miniatura de 2019 que se abre cada día vale más que una de
//! ayer que nadie volvió a ver.
//!
//! Y de ahí sale [`touch`], que parece un detalle y no lo es: Windows
//! trae desactivada la actualización de la fecha de acceso
//! (`NtfsDisableLastAccessUpdate`, así por defecto desde Vista), o sea
//! que **leer un archivo no deja constancia de que se leyó**. Sin tocarla
//! a mano, el LRU acabaría ordenando por fecha de escritura y tirando
//! justo lo que más se usa.

use std::fs;
use std::path::Path;
use std::time::{Duration, SystemTime};

/// Cada cuánto vale la pena rejuvenecer un archivo de caché.
///
/// La purga decide por presupuesto, así que la resolución que necesita es
/// de horas, no de milisegundos. Ver [`touch`].
const TOUCH_INTERVAL: Duration = Duration::from_secs(60 * 60);

/// Deja la caché en `root` por debajo de `budget`, tirando lo más viejo.
///
/// No devuelve error a propósito: una purga que falla deja la caché
/// grande, y eso no es motivo para molestar a nadie. Tampoco aborta por
/// una entrada ilegible — misma regla que el escaneo.
pub fn to_budget(root: &Path, budget: u64) {
    let mut files = Vec::new();
    let mut total: u64 = 0;

    /* Que no se pueda leer la raíz es lo normal la primera vez: la
     * carpeta no existe hasta que se guarda algo. */
    let Ok(shards) = fs::read_dir(root) else {
        return;
    };

    for shard in shards.flatten() {
        let Ok(entries) = fs::read_dir(shard.path()) else {
            continue;
        };

        for entry in entries.flatten() {
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if !meta.is_file() {
                continue;
            }

            let used = meta
                .accessed()
                .or_else(|_| meta.modified())
                .unwrap_or(SystemTime::UNIX_EPOCH);

            total += meta.len();
            files.push((used, meta.len(), entry.path()));
        }
    }

    /* El caso normal, y barato: cabe. Se sale sin ordenar ni borrar. */
    if total <= budget {
        return;
    }

    // Lo más antiguo primero: es lo que se va.
    files.sort_by_key(|(used, _, _)| *used);

    for (_, size, path) in files {
        if total <= budget {
            break;
        }
        if fs::remove_file(&path).is_ok() {
            total = total.saturating_sub(size);
        }
    }
}

/// Marca el archivo como usado ahora.
///
/// Se llama en cada acierto de caché. Sin esto, [`to_budget`] ordenaría
/// por fecha de escritura en Windows (ver la cabecera del módulo) y la
/// purga tiraría lo más visto por ser lo más antiguo.
///
/// Best-effort: si falla, lo peor que pasa es que ese archivo parezca más
/// viejo de lo que es. No se usa el crate `filetime` que lista `PLAN.md`
/// §4 porque `File::set_times` está en la stdlib desde 1.75.
pub fn touch(path: &Path) {
    let now = SystemTime::now();

    /* Solo si la fecha ya es vieja.
     *
     * Antes se tocaba en CADA acierto, y un acierto es lo que ocurre al
     * desplazarse por una cuadrícula ya generada: abrir el archivo para
     * leerlo, cerrarlo, y **volver a abrirlo en modo escritura** solo para
     * ponerle la hora. Dos aperturas por miniatura, una de escritura, y la
     * respuesta esperando a que termine.
     *
     * La purga reparte por presupuesto, no por milisegundos: le da
     * exactamente igual si un archivo se vio hace cinco minutos o hace
     * cincuenta. Con un umbral de una hora el LRU decide lo mismo y el
     * desplazamiento deja de escribir en disco. */
    if let Ok(meta) = fs::metadata(path) {
        let used = meta.accessed().or_else(|_| meta.modified()).ok();
        if let Some(used) = used {
            if now.duration_since(used).is_ok_and(|age| age < TOUCH_INTERVAL) {
                return;
            }
        }
    }

    let _ = fs::OpenOptions::new().write(true).open(path).and_then(|file| {
        file.set_times(fs::FileTimes::new().set_accessed(now).set_modified(now))
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::Duration;

    struct TempRoot(PathBuf);

    impl TempRoot {
        fn new() -> Self {
            static N: AtomicUsize = AtomicUsize::new(0);
            let dir = std::env::temp_dir().join(format!(
                "cyberview-purge-{}-{}",
                std::process::id(),
                N.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }

        /// Un archivo de `bytes` bytes en su shard, con la fecha dada.
        ///
        /// La fecha se pone a mano y no durmiendo entre escrituras: la
        /// resolución del reloj del sistema de archivos puede ser de
        /// varios milisegundos, y un test que depende de eso parpadea.
        fn put(&self, name: &str, bytes: usize, age: Duration) -> PathBuf {
            let shard = self.0.join(&name[..2]);
            fs::create_dir_all(&shard).unwrap();

            let path = shard.join(format!("{name}.jpg"));
            fs::write(&path, vec![b'x'; bytes]).unwrap();

            let when = SystemTime::now() - age;
            let file = fs::OpenOptions::new().write(true).open(&path).unwrap();
            file.set_times(fs::FileTimes::new().set_accessed(when).set_modified(when))
                .unwrap();

            path
        }
    }

    impl Drop for TempRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn a_cache_that_fits_is_left_alone() {
        let fx = TempRoot::new();
        let a = fx.put("aa01", 100, Duration::from_secs(600));
        let b = fx.put("bb02", 100, Duration::from_secs(1));

        to_budget(&fx.0, 1_000);

        assert!(a.exists());
        assert!(b.exists());
    }

    /// La rama que de verdad importa y que nadie había probado: cuando no
    /// cabe, se va lo más viejo y se queda lo más reciente.
    #[test]
    fn over_budget_the_oldest_goes_first() {
        let fx = TempRoot::new();
        let oldest = fx.put("aa01", 100, Duration::from_secs(9_000));
        let middle = fx.put("bb02", 100, Duration::from_secs(600));
        let newest = fx.put("cc03", 100, Duration::from_secs(1));

        // Caben dos de tres.
        to_budget(&fx.0, 250);

        assert!(!oldest.exists(), "no se tiró el más viejo");
        assert!(middle.exists(), "se tiró uno que cabía");
        assert!(newest.exists(), "se tiró el más reciente");
    }

    /// Y para de borrar en cuanto cabe: no vacía la caché entera.
    #[test]
    fn it_stops_as_soon_as_it_fits() {
        let fx = TempRoot::new();
        let files: Vec<PathBuf> = (0..5)
            .map(|i| fx.put(&format!("{i}{i}0{i}"), 100, Duration::from_secs(9_000 - i * 100)))
            .collect();

        to_budget(&fx.0, 300);

        let left = files.iter().filter(|p| p.exists()).count();
        assert_eq!(left, 3, "quedaron {left} y caben 3");
    }

    /// Un acierto de caché rejuvenece el archivo, así que la purga
    /// siguiente ya no lo elige. Es lo que convierte esto en un LRU de
    /// verdad y no en "se va lo que se escribió antes".
    #[test]
    fn touching_a_file_saves_it_from_the_next_purge() {
        let fx = TempRoot::new();
        let old_but_used = fx.put("aa01", 100, Duration::from_secs(9_000));
        let never_used = fx.put("bb02", 100, Duration::from_secs(600));

        touch(&old_but_used);
        to_budget(&fx.0, 150);

        assert!(old_but_used.exists(), "se tiró el que se acababa de usar");
        assert!(!never_used.exists(), "se conservó el que nadie mira");
    }

    /// Lo que hace barato desplazarse por una cuadrícula ya generada: una
    /// fecha reciente no se reescribe.
    #[test]
    fn touching_a_recent_file_writes_nothing() {
        let fx = TempRoot::new();
        let path = fx.put("aa01", 10, Duration::from_secs(60));

        let before = fs::metadata(&path).unwrap().modified().unwrap();
        touch(&path);
        let after = fs::metadata(&path).unwrap().modified().unwrap();

        assert_eq!(before, after, "reescribió una fecha de hace un minuto");
    }

    /// Y una vieja sí, o el LRU dejaría de saber qué se usa.
    #[test]
    fn touching_an_old_file_does_rewrite_it() {
        let fx = TempRoot::new();
        let path = fx.put("aa01", 10, Duration::from_secs(9_000));

        let before = fs::metadata(&path).unwrap().modified().unwrap();
        touch(&path);
        let after = fs::metadata(&path).unwrap().modified().unwrap();

        assert!(after > before, "no rejuveneció un archivo de hace dos horas");
    }

    #[test]
    fn a_cache_that_does_not_exist_yet_is_not_an_error() {
        let fx = TempRoot::new();
        to_budget(&fx.0.join("todavia-no"), 100);
    }

    #[test]
    fn an_empty_cache_is_not_an_error() {
        let fx = TempRoot::new();
        to_budget(&fx.0, 0);
    }

    /// Un presupuesto de cero lo tira todo, que es lo que pide "vaciar la
    /// caché" de Tools → Cache.
    #[test]
    fn a_budget_of_zero_empties_it() {
        let fx = TempRoot::new();
        let a = fx.put("aa01", 100, Duration::from_secs(600));
        let b = fx.put("bb02", 100, Duration::from_secs(1));

        to_budget(&fx.0, 0);

        assert!(!a.exists());
        assert!(!b.exists());
    }

    /// Lo que no es un archivo no se cuenta ni se borra.
    #[test]
    fn a_directory_inside_a_shard_is_left_alone() {
        let fx = TempRoot::new();
        fx.put("aa01", 100, Duration::from_secs(600));

        let stray = fx.0.join("aa").join("una-carpeta");
        fs::create_dir_all(&stray).unwrap();

        to_budget(&fx.0, 0);

        assert!(stray.exists());
    }
}
