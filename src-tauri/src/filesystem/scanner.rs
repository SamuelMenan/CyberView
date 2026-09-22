//! El recorrido del disco. **No devuelve un array.**
//!
//! Regla de CLAUDE.md: el escaneo emite eventos. Aquí eso se traduce en
//! un [`ScanSink`]: el walker empuja lotes, progreso y errores conforme
//! los encuentra, y quien recibe decide qué hacer con ellos. La capa de
//! Tauri los convierte en `scan:batch`, `scan:progress` y `scan:error`;
//! las pruebas los meten en un `Vec`.
//!
//! Esa indirección es lo que hace testeable el escaneo: aquí no se
//! importa nada de Tauri, así que se prueba contra carpetas de verdad sin
//! levantar una ventana. Y es también lo que cumple la promesa de que la
//! galería se llena con los primeros 200 archivos y no a los tres
//! minutos: el sink recibe el primer lote mucho antes de que el walker
//! termine.
//!
//! # Un fallo por entrada no aborta nada
//!
//! Es la regla que más código explica. Una carpeta ilegible produce un
//! `error` en el sink y el walker **sigue**. Un escaneo con 3 carpetas
//! rotas devuelve los otros 4.997 archivos y cuenta los saltos. Por eso
//! `scan` no devuelve `Result`: no hay un fallo global que devolver, solo
//! fallos parciales que ya viajaron por el sink.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::UNIX_EPOCH;

use serde::Serialize;
use walkdir::WalkDir;

use crate::error::CvError;
use crate::filesystem::skip;
use crate::media::formats::{self, MediaKind};

/// `PLAN.md` §6. Doce niveles es mucho más de lo que anida una tarjeta
/// (`DCIM/100MSDCF/` son dos) y corta en seco cualquier estructura
/// patológica sin tener que razonar sobre ciclos.
const MAX_DEPTH: usize = 12;

/// Cada cuántos archivos se vacía el lote. `PLAN.md` §2.2.
const BATCH_SIZE: usize = 200;

/// Cada cuántas entradas se mira si hay que cancelar. Consultar un
/// `AtomicBool` es barato, pero no gratis, y a 5.000 archivos la
/// diferencia entre mirarlo siempre y mirarlo cada 64 es medible.
/// Con 64, cancelar se nota como instantáneo.
const CANCEL_CHECK_INTERVAL: u64 = 64;

/// Una entrada de la biblioteca.
///
/// El EXIF **no** se lee aquí: triplicaría el tiempo del escaneo y se lee
/// bajo demanda (`PLAN.md` §6). Esto es solo lo que el walker ya sabe sin
/// abrir el archivo.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaItem {
    /// blake3 corto de la ruta absoluta. Estable entre escaneos, que es
    /// lo que permite conservar la selección al re-escanear.
    pub id: String,
    pub path: PathBuf,
    pub file_name: String,
    pub size: u64,
    /// Milisegundos desde el epoch. `None` si el sistema de archivos no
    /// lo da — FAT32 lo da, pero una unidad de red puede no darlo, y eso
    /// no es motivo para perder el archivo.
    pub modified: Option<u64>,
    pub kind: MediaKind,
}

/// El recuento final. Viaja en `scan:finished`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanTotals {
    pub dirs: u64,
    pub files: u64,
    pub bytes: u64,
    /// Entradas que fallaron. Es el número de "3 folders skipped" de la
    /// barra de estado.
    pub skipped: u64,
    /// Si el escaneo acabó porque lo cancelaron. Los totales siguen
    /// siendo válidos: son lo que se alcanzó a ver.
    pub cancelled: bool,
}

/// Lo que el walker va empujando. La capa de Tauri lo convierte en
/// eventos; las pruebas lo guardan en un `Vec`.
pub trait ScanSink {
    /// Un lote de archivos. Llega cada [`BATCH_SIZE`], y el resto al
    /// final.
    fn batch(&mut self, items: Vec<MediaItem>);

    /// Avance. El walker lo llama en cada lote; el estrangulamiento a
    /// 4/s de `PLAN.md` §2.2 es cosa de quien recibe, porque solo él sabe
    /// qué es caro: aquí llamar a una función no cuesta nada, emitir un
    /// evento de IPC sí.
    fn progress(&mut self, totals: ScanTotals);

    /// Una entrada que no se pudo leer. **No aborta**: el walker sigue.
    fn error(&mut self, error: CvError);
}

/// El identificador estable de `PLAN.md` §6: blake3 corto de la ruta
/// absoluta.
///
/// 16 caracteres hex son 64 bits. Para las decenas de miles de archivos
/// de una tarjeta, la probabilidad de colisión es despreciable, y es
/// bastante más corto de llevar por el IPC que los 64 completos.
pub fn stable_id(path: &Path) -> String {
    let bytes = path.to_string_lossy();
    blake3::hash(bytes.as_bytes()).to_hex()[..16].to_string()
}

fn to_millis(time: std::time::SystemTime) -> Option<u64> {
    time.duration_since(UNIX_EPOCH).ok().map(|d| d.as_millis() as u64)
}

/// Recorre `root` y empuja lo que encuentra al sink.
///
/// No devuelve `Result` a propósito: los fallos por entrada ya viajaron
/// por `sink.error()` y no hay nada global que fallar. Si `root` no se
/// puede abrir siquiera, eso también sale como un error por el sink y los
/// totales vuelven a cero — la UI dirá "0 archivos" y el motivo, en vez
/// de romperse.
pub fn scan(root: &Path, cancel: &AtomicBool, sink: &mut impl ScanSink) -> ScanTotals {
    scan_many(std::slice::from_ref(&root.to_path_buf()), cancel, sink)
}

/// Lo mismo, pero desde varias raíces a la vez.
///
/// Existe por `SPEC.md` §24: sobre la ventana se puede soltar una
/// carpeta, un `DCIM`, o **un puñado de archivos sueltos**. Ese último
/// caso es el que pide esto — cinco JPG seleccionados en el Explorador
/// son cinco raíces, no una.
///
/// No hace falta un camino aparte para los archivos: `WalkDir` sobre un
/// archivo devuelve ese archivo, así que un JPG suelto recorre el mismo
/// código que una carpeta de 4.000. Un caso especial aquí sería un
/// segundo sitio donde arreglar el mismo fallo.
///
/// Los totales son de la operación entera, no de cada raíz: el usuario
/// soltó una cosa y quiere un número.
pub fn scan_many(roots: &[PathBuf], cancel: &AtomicBool, sink: &mut impl ScanSink) -> ScanTotals {
    let roots = prune_nested(roots);

    let mut totals = ScanTotals::default();
    let mut batch: Vec<MediaItem> = Vec::with_capacity(BATCH_SIZE);
    let mut seen: u64 = 0;

    let walker = roots.iter().flat_map(|root| {
        WalkDir::new(root)
            .follow_links(false) // PLAN.md §4: no seguir enlaces, ni ciclos ni sorpresas
            .max_depth(MAX_DEPTH)
            .into_iter()
            .filter_entry(|e| !skip::is_skipped(e.path(), e.file_type().is_dir()))
    });

    for entry in walker {
        seen += 1;
        if seen.is_multiple_of(CANCEL_CHECK_INTERVAL) && cancel.load(Ordering::Relaxed) {
            totals.cancelled = true;
            break;
        }

        let entry = match entry {
            Ok(entry) => entry,
            Err(err) => {
                totals.skipped += 1;
                sink.error(walkdir_error(&err));
                continue;
            }
        };

        if entry.file_type().is_dir() {
            totals.dirs += 1;
            continue;
        }

        let path = entry.path();
        let kind = formats::kind_for_path(path);
        if !kind.is_supported() {
            continue;
        }

        // El `stat` es lo único que puede fallar por archivo, y falla de
        // verdad: una tarjeta con sectores malos, o retirada a media
        // lectura, muere aquí y no en el walker.
        let metadata = match entry.metadata() {
            Ok(m) => m,
            Err(err) => {
                totals.skipped += 1;
                sink.error(walkdir_error(&err));
                continue;
            }
        };

        totals.files += 1;
        totals.bytes += metadata.len();

        batch.push(MediaItem {
            id: stable_id(path),
            path: path.to_path_buf(),
            file_name: entry.file_name().to_string_lossy().into_owned(),
            size: metadata.len(),
            modified: metadata.modified().ok().and_then(to_millis),
            kind,
        });

        if batch.len() >= BATCH_SIZE {
            sink.batch(std::mem::take(&mut batch));
            batch.reserve(BATCH_SIZE);
            sink.progress(totals);
        }
    }

    if !batch.is_empty() {
        sink.batch(batch);
    }
    sink.progress(totals);
    totals
}

/// Quita las raíces que ya cuelgan de otra raíz.
///
/// Soltar una carpeta **y** un archivo de dentro es un gesto perfectamente
/// normal en el Explorador, y sin esto ese archivo se contaría dos veces:
/// aparecería duplicado en la cuadrícula y sumaría dos veces a los bytes.
///
/// También quita los repetidos exactos, que es el mismo problema visto de
/// cerca.
fn prune_nested(roots: &[PathBuf]) -> Vec<PathBuf> {
    let mut kept: Vec<PathBuf> = Vec::with_capacity(roots.len());

    for root in roots {
        if kept.iter().any(|other| root.starts_with(other)) {
            continue;
        }
        /* Y al revés: si esta raíz contiene a alguna ya aceptada, la que
         * sobra es la de dentro. Pasa cuando el orden llega al revés. */
        kept.retain(|other| !other.starts_with(root));
        kept.push(root.clone());
    }

    kept
}

/// Traduce un error de `walkdir` a `CvError`.
///
/// `walkdir` envuelve un `io::Error` y sabe sobre qué ruta falló, que es
/// justo lo que `CvError::from_io` necesita y `io::Error` no lleva.
/// Cuando no hay ruta —un ciclo de enlaces— cae en `Unexpected`, que es
/// honesto: no hay nada útil que decirle al usuario sobre eso.
fn walkdir_error(err: &walkdir::Error) -> CvError {
    let path = err.path().map(Path::to_path_buf);
    match (path, err.io_error()) {
        (Some(path), Some(io)) => CvError::from_io(path, io),
        (Some(path), None) => CvError::Unreadable { path, detail: Some(err.to_string()) },
        (None, _) => CvError::Unexpected { detail: Some(err.to_string()) },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::AtomicUsize;

    /// Carpeta de pruebas bajo la temporal del sistema.
    ///
    /// **Este es el único sitio de `src-tauri/` que escribe o borra**, y
    /// vive bajo `#[cfg(test)]`. No toca nunca una ruta de origen: el
    /// invariante de CLAUDE.md sigue en pie donde importa, que es el
    /// código de producción.
    struct Fixture {
        root: PathBuf,
    }

    impl Fixture {
        fn new() -> Self {
            static COUNTER: AtomicUsize = AtomicUsize::new(0);
            let unique = format!(
                "cyberview-test-{}-{}",
                std::process::id(),
                COUNTER.fetch_add(1, Ordering::Relaxed)
            );
            let root = std::env::temp_dir().join(unique);
            fs::create_dir_all(&root).expect("crear la carpeta de pruebas");
            Self { root }
        }

        /// Crea `rel` con `bytes` bytes de relleno, y sus carpetas padre.
        fn file(&self, rel: &str, bytes: usize) -> PathBuf {
            let path = self.root.join(rel);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, vec![b'x'; bytes]).unwrap();
            path
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    #[derive(Default)]
    struct Recorder {
        items: Vec<MediaItem>,
        batches: usize,
        progress_calls: usize,
        errors: Vec<CvError>,
    }

    impl ScanSink for Recorder {
        fn batch(&mut self, items: Vec<MediaItem>) {
            self.batches += 1;
            self.items.extend(items);
        }
        fn progress(&mut self, _totals: ScanTotals) {
            self.progress_calls += 1;
        }
        fn error(&mut self, error: CvError) {
            self.errors.push(error);
        }
    }

    fn run(root: &Path) -> (Recorder, ScanTotals) {
        let mut rec = Recorder::default();
        let totals = scan(root, &AtomicBool::new(false), &mut rec);
        (rec, totals)
    }

    fn run_many(roots: &[PathBuf]) -> (Recorder, ScanTotals) {
        let mut rec = Recorder::default();
        let totals = scan_many(roots, &AtomicBool::new(false), &mut rec);
        (rec, totals)
    }

    fn names(rec: &Recorder) -> Vec<String> {
        let mut n: Vec<String> = rec.items.iter().map(|i| i.file_name.clone()).collect();
        n.sort();
        n
    }

    #[test]
    fn finds_media_and_ignores_the_rest() {
        let fx = Fixture::new();
        fx.file("DCIM/100MSDCF/DSC01234.JPG", 10);
        fx.file("DCIM/100MSDCF/DSC01235.MPO", 20);
        fx.file("MP_ROOT/100ANV01/MAH00001.MP4", 30);
        fx.file("DCIM/100MSDCF/notas.txt", 5);
        fx.file("DCIM/100MSDCF/MAH00001.THM", 5);

        let (rec, totals) = run(&fx.root);

        assert_eq!(names(&rec), ["DSC01234.JPG", "DSC01235.MPO", "MAH00001.MP4"]);
        assert_eq!(totals.files, 3);
        assert_eq!(totals.bytes, 60, "solo cuenta los medios");
        assert_eq!(totals.skipped, 0);
        assert!(!totals.cancelled);
    }

    /// El AVCHD vive fuera de `DCIM/`. Si el walker se limitara a esa
    /// carpeta, estos vídeos desaparecerían sin que nadie lo notara.
    #[test]
    fn reaches_avchd_outside_dcim() {
        let fx = Fixture::new();
        fx.file("PRIVATE/AVCHD/BDMV/STREAM/00000.MTS", 10);
        fx.file("MSSONY/MOML0001/MOV00001.MPG", 10);

        let (rec, _) = run(&fx.root);
        assert_eq!(names(&rec), ["00000.MTS", "MOV00001.MPG"]);
    }

    #[test]
    fn honours_the_skip_list() {
        let fx = Fixture::new();
        fx.file("DCIM/DSC01234.JPG", 10);
        fx.file("$RECYCLE.BIN/DSC09999.JPG", 10);
        fx.file("System Volume Information/DSC09998.JPG", 10);
        fx.file("MISC/DSC09997.JPG", 10);
        fx.file("DCIM/._DSC01234.JPG", 4);
        fx.file("DCIM/Thumbs.db", 4);

        let (rec, totals) = run(&fx.root);
        assert_eq!(names(&rec), ["DSC01234.JPG"]);
        assert_eq!(totals.files, 1);
    }

    /// La promesa de `PLAN.md` §2.2: la galería se llena con los primeros
    /// 200, no al final.
    #[test]
    fn emits_batches_before_finishing() {
        let fx = Fixture::new();
        for i in 0..(BATCH_SIZE + 50) {
            fx.file(&format!("DCIM/DSC{i:05}.JPG"), 1);
        }

        let (rec, totals) = run(&fx.root);
        assert_eq!(totals.files as usize, BATCH_SIZE + 50);
        assert_eq!(rec.items.len(), BATCH_SIZE + 50);
        assert_eq!(rec.batches, 2, "uno completo y el resto al final");
        assert!(rec.progress_calls >= 2);
    }

    #[test]
    fn ids_are_stable_and_unique() {
        let fx = Fixture::new();
        fx.file("DCIM/A.JPG", 1);
        fx.file("DCIM/B.JPG", 1);

        let (first, _) = run(&fx.root);
        let (second, _) = run(&fx.root);

        assert_eq!(first.items.len(), 2);
        assert_eq!(
            first.items.iter().map(|i| i.id.clone()).collect::<Vec<_>>(),
            second.items.iter().map(|i| i.id.clone()).collect::<Vec<_>>(),
            "el mismo archivo mantiene su id entre escaneos"
        );
        assert_ne!(first.items[0].id, first.items[1].id);
        assert_eq!(first.items[0].id.len(), 16);
    }

    /// Una raíz que no existe no revienta: sale por el sink como un error
    /// y los totales quedan a cero.
    #[test]
    fn a_missing_root_reports_instead_of_exploding() {
        let fx = Fixture::new();
        let missing = fx.root.join("no-existe");

        let (rec, totals) = run(&missing);

        assert_eq!(totals.files, 0);
        assert_eq!(totals.skipped, 1);
        assert_eq!(rec.errors.len(), 1);
        assert_eq!(rec.errors[0].code(), "not-found");
    }

    /// La regla que más código explica: un fallo por entrada no aborta.
    ///
    /// Se prueba llamando al walker una vez por raíz y sumando, que es
    /// justo lo que hace el bucle: la rota reporta y no aporta, las
    /// buenas aportan. Provocar un fallo *a mitad* de un recorrido hace
    /// falta una tarjeta con sectores malos o una carpeta sin permisos,
    /// y montar eso en Windows sin administrador no es fiable — por eso
    /// lo que se fija aquí es el contrato, no el accidente.
    #[test]
    fn a_broken_entry_reports_and_the_good_ones_still_arrive() {
        let fx = Fixture::new();
        fx.file("DCIM/DSC00001.JPG", 10);
        fx.file("DCIM/DSC00002.JPG", 10);

        let mut rec = Recorder::default();
        let cancel = AtomicBool::new(false);

        let broken = scan(&fx.root.join("no-existe"), &cancel, &mut rec);
        let good = scan(&fx.root, &cancel, &mut rec);

        assert_eq!(broken.skipped, 1);
        assert_eq!(broken.files, 0);
        assert_eq!(rec.errors.len(), 1, "la rota reporta una vez");

        assert_eq!(good.files, 2, "y no deja a las buenas sin escanear");
        assert_eq!(good.skipped, 0);
        assert_eq!(rec.items.len(), 2);
    }

    /// Cada entrada fallida suma exactamente un error y un salto. Si
    /// alguna vez dejan de ir a la par, la barra de estado mentiría sobre
    /// cuántas carpetas se saltaron.
    /// `SPEC.md` §24: se pueden soltar archivos sueltos, no solo
    /// carpetas. Cinco JPG del Explorador son cinco raices.
    #[test]
    fn loose_files_are_scanned_without_their_folder() {
        let fx = Fixture::new();
        let a = fx.file("holiday/DSC01.JPG", 10);
        let b = fx.file("holiday/DSC02.JPG", 20);
        fx.file("holiday/DSC03.JPG", 40);

        let (rec, totals) = run_many(&[a, b]);

        assert_eq!(names(&rec), vec!["DSC01.JPG", "DSC02.JPG"]);
        assert_eq!(totals.files, 2);
        assert_eq!(totals.bytes, 30);
    }

    #[test]
    fn several_folders_add_up_to_one_set_of_totals() {
        let fx = Fixture::new();
        fx.file("one/A.JPG", 10);
        fx.file("two/B.JPG", 20);

        let (rec, totals) = run_many(&[fx.root.join("one"), fx.root.join("two")]);

        assert_eq!(names(&rec), vec!["A.JPG", "B.JPG"]);
        assert_eq!(totals.files, 2);
        assert_eq!(totals.bytes, 30);
    }

    /// Soltar una carpeta y un archivo de dentro es un gesto normal, y
    /// sin podar, ese archivo saldria dos veces en la cuadricula y
    /// contaria dos veces en los bytes.
    #[test]
    fn a_file_inside_a_dropped_folder_is_not_counted_twice() {
        let fx = Fixture::new();
        let folder = fx.root.join("holiday");
        let inside = fx.file("holiday/DSC01.JPG", 10);

        let (rec, totals) = run_many(&[folder, inside]);

        assert_eq!(names(&rec), vec!["DSC01.JPG"]);
        assert_eq!(totals.files, 1);
        assert_eq!(totals.bytes, 10);
    }

    /// Y al reves: la carpeta puede llegar despues del archivo.
    #[test]
    fn the_order_of_the_dropped_paths_does_not_matter() {
        let fx = Fixture::new();
        let folder = fx.root.join("holiday");
        let inside = fx.file("holiday/DSC01.JPG", 10);

        let (rec, totals) = run_many(&[inside, folder]);

        assert_eq!(names(&rec), vec!["DSC01.JPG"]);
        assert_eq!(totals.files, 1);
    }

    #[test]
    fn the_same_path_twice_is_scanned_once() {
        let fx = Fixture::new();
        fx.file("holiday/DSC01.JPG", 10);
        let folder = fx.root.join("holiday");

        let (rec, _) = run_many(&[folder.clone(), folder]);

        assert_eq!(names(&rec), vec!["DSC01.JPG"]);
    }

    /// Una ruta que ya no esta no aborta las demas: mismo trato que una
    /// carpeta ilegible a mitad del recorrido.
    #[test]
    fn a_missing_dropped_path_does_not_lose_the_others() {
        let fx = Fixture::new();
        fx.file("one/A.JPG", 10);

        let (rec, totals) = run_many(&[fx.root.join("one"), fx.root.join("gone")]);

        assert_eq!(names(&rec), vec!["A.JPG"]);
        assert_eq!(totals.files, 1);
        assert_eq!(totals.skipped, 1);
    }

    #[test]
    fn skipped_count_matches_the_errors_pushed() {
        let fx = Fixture::new();
        let mut rec = Recorder::default();
        let cancel = AtomicBool::new(false);

        let mut expected = 0;
        for name in ["no-existe-1", "no-existe-2", "no-existe-3"] {
            expected += scan(&fx.root.join(name), &cancel, &mut rec).skipped;
        }

        assert_eq!(expected, 3);
        assert_eq!(rec.errors.len(), 3);
        assert!(rec.errors.iter().all(|e| e.code() == "not-found"));
    }

    #[test]
    fn cancelling_stops_the_walk_and_keeps_what_was_seen() {
        let fx = Fixture::new();
        for i in 0..500 {
            fx.file(&format!("DCIM/DSC{i:05}.JPG"), 1);
        }

        let mut rec = Recorder::default();
        let cancel = AtomicBool::new(true); // ya cancelado al arrancar
        let totals = scan(&fx.root, &cancel, &mut rec);

        assert!(totals.cancelled);
        assert!(
            (totals.files as usize) < 500,
            "cancelar tiene que cortar, no terminar el recorrido"
        );
    }

    #[test]
    fn metadata_comes_from_the_file_itself() {
        let fx = Fixture::new();
        fx.file("DCIM/DSC01234.JPG", 1234);

        let (rec, _) = run(&fx.root);
        let item = &rec.items[0];

        assert_eq!(item.size, 1234);
        assert_eq!(item.kind, MediaKind::Image);
        assert_eq!(item.file_name, "DSC01234.JPG");
        assert!(item.modified.is_some(), "NTFS da mtime");
    }

    #[test]
    fn stable_id_is_deterministic_and_short() {
        let a = stable_id(Path::new(r"E:\DCIM\DSC01234.JPG"));
        let b = stable_id(Path::new(r"E:\DCIM\DSC01234.JPG"));
        let c = stable_id(Path::new(r"E:\DCIM\DSC01235.JPG"));

        assert_eq!(a, b);
        assert_ne!(a, c);
        assert_eq!(a.len(), 16);
        assert!(a.chars().all(|ch| ch.is_ascii_hexdigit()));
    }
}
