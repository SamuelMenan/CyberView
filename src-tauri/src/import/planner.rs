//! Fase 1: calcular qué pasaría. **No escribe nada.**
//!
//! `PLAN.md` §10 parte la importación en dos porque preguntar a mitad de
//! copia es insoportable: con 300 archivos y 40 conflictos, resolverlos
//! de uno en uno mientras el disco trabaja es la peor experiencia
//! posible. Aquí se calcula todo, la UI resuelve de una vez con "aplicar
//! a todos", y solo entonces se copia.
//!
//! Que este módulo no escriba es comprobable: no hay una sola llamada de
//! creación, copia, renombrado ni borrado en el archivo.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::error::CvError;
use crate::import::layout::{self, LayoutContext};
use crate::media::formats;
use crate::metadata::exif;

/// Los tres estados de `PLAN.md` §10.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ImportStatus {
    New,
    Conflict,
    /// Mismo tamaño y mismo mtime que lo que ya hay: casi con seguridad
    /// el mismo archivo ya importado. La UI preselecciona SKIP para no
    /// preguntar lo obvio (`PLAN.md` §11, nivel 2).
    IdenticalDuplicate,
}

/// Lo que ya hay en el destino, para que el diálogo enseñe los dos lados.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExistingFile {
    pub size: u64,
    pub modified: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportEntry {
    /// El id estable del origen, el mismo que usa la galería.
    pub id: String,
    pub source: PathBuf,
    pub destination: PathBuf,
    pub file_name: String,
    pub size: u64,
    pub modified: Option<u64>,
    pub status: ImportStatus,
    /// Solo cuando hay algo en el destino.
    pub existing: Option<ExistingFile>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportTotals {
    pub new: u64,
    pub conflicts: u64,
    pub duplicates: u64,
    /// Entradas que no se pudieron leer. No abortan el plan.
    pub skipped: u64,
    /// Bytes de lo que se copiaría, sin contar los duplicados idénticos.
    pub bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPlan {
    pub id: String,
    pub destination_root: PathBuf,
    pub entries: Vec<ImportEntry>,
    pub totals: ImportTotals,
}

/// Calcula el plan.
///
/// Los fallos por entrada **no abortan**: un archivo que desapareció
/// entre el escaneo y ahora suma a `skipped` y el resto sigue
/// (`PLAN.md` §10).
pub fn plan(
    sources: &[PathBuf],
    destination_root: &Path,
    template: &str,
    plan_id: String,
) -> ImportPlan {
    let mut entries = Vec::with_capacity(sources.len());
    let mut totals = ImportTotals::default();

    /* Dos archivos distintos pueden querer el mismo destino: dos tarjetas
     * con `DSC01234.JPG`, o dos carpetas de la misma. El disco no lo
     * delata porque todavía no hay nada escrito, así que se lleva cuenta
     * aparte — si no, el segundo pisaría al primero durante la copia y
     * el plan habría prometido "New" para los dos. */
    let mut claimed: HashSet<PathBuf> = HashSet::new();

    for source in sources {
        let Some(entry) = describe(source, destination_root, template) else {
            totals.skipped += 1;
            continue;
        };

        let mut entry = entry;
        // `insert` devuelve false si ya estaba: dos orígenes que quieren
        // el mismo destino, algo que el disco no delata porque todavía no
        // se ha escrito nada.
        if !claimed.insert(entry.destination.clone()) {
            entry.status = ImportStatus::Conflict;
        }

        match entry.status {
            ImportStatus::New => {
                totals.new += 1;
                totals.bytes += entry.size;
            }
            ImportStatus::Conflict => {
                totals.conflicts += 1;
                totals.bytes += entry.size;
            }
            // Un duplicado idéntico no se copia, así que no suma bytes.
            ImportStatus::IdenticalDuplicate => totals.duplicates += 1,
        }

        entries.push(entry);
    }

    ImportPlan {
        id: plan_id,
        destination_root: destination_root.to_path_buf(),
        entries,
        totals,
    }
}

/// `None` si el origen no se puede leer. No es un error del plan entero.
fn describe(source: &Path, root: &Path, template: &str) -> Option<ImportEntry> {
    let metadata = std::fs::metadata(source).ok()?;
    if !metadata.is_file() {
        return None;
    }

    let file_name = source.file_name()?.to_str()?.to_string();
    let modified = modified_ms(&metadata);

    /* La fecha sale del EXIF y solo cae al mtime si no hay. Es lo que
     * hace que una foto de 2012 aterrice en 2012 y no en la carpeta de
     * hoy, que es el motivo entero de leer EXIF aquí. */
    let data = exif::read(source);
    let (year, month, day) = date_parts(data.taken_at.as_deref()).unwrap_or((1970, 1, 1));

    let relative = layout::render(
        template,
        &LayoutContext {
            year,
            month,
            day,
            kind: formats::kind_for_path(source),
            camera: data.model.clone(),
        },
    );

    /* El cinturón sobre los tirantes de `sanitize`. Si alguna vez una
     * ruta se saliera, aquí muere en vez de acabar en una copia. */
    if !layout::is_contained(&relative) {
        return None;
    }

    let destination = root.join(&relative).join(&file_name);
    let existing = std::fs::metadata(&destination).ok().map(|m| ExistingFile {
        size: m.len(),
        modified: modified_ms(&m),
    });

    let status = classify(metadata.len(), modified, existing.as_ref());

    Some(ImportEntry {
        id: crate::filesystem::scanner::stable_id(source),
        source: source.to_path_buf(),
        destination,
        file_name,
        size: metadata.len(),
        modified,
        status,
        existing,
    })
}

/// `PLAN.md` §11, niveles 1 y 2.
///
/// El nivel 3 —hash de contenido— **no** se hace aquí: solo si el tamaño
/// coincide pero el mtime no, o si el usuario pulsa "Verify". Hashear
/// durante el plan convertiría una operación instantánea en minutos.
fn classify(size: u64, modified: Option<u64>, existing: Option<&ExistingFile>) -> ImportStatus {
    let Some(existing) = existing else {
        return ImportStatus::New;
    };

    // Los dos tienen que coincidir, y el mtime tiene que existir por los
    // dos lados: dos `None` no son una coincidencia, son dos ausencias.
    let same_size = existing.size == size;
    let same_time = matches!((modified, existing.modified), (Some(a), Some(b)) if a == b);

    if same_size && same_time {
        ImportStatus::IdenticalDuplicate
    } else {
        ImportStatus::Conflict
    }
}

fn modified_ms(metadata: &std::fs::Metadata) -> Option<u64> {
    metadata
        .modified()
        .ok()?
        .duration_since(std::time::UNIX_EPOCH)
        .ok()
        .map(|d| d.as_millis() as u64)
}

/// `YYYY-MM-DDTHH:MM:SS` a sus tres números.
fn date_parts(stamp: Option<&str>) -> Option<(u32, u32, u32)> {
    let stamp = stamp?;
    let date = stamp.split('T').next()?;
    let mut parts = date.split('-');

    Some((
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
    ))
}

/// Traduce un plan vacío en el error que corresponde, para que la UI diga
/// algo útil en vez de enseñar una lista en blanco.
pub fn empty_reason(plan: &ImportPlan) -> Option<CvError> {
    plan.entries.is_empty().then(|| CvError::Unexpected {
        detail: Some(format!("plan {} sin entradas legibles", plan.id)),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicUsize, Ordering};

    /* Igual que en el escáner: el ÚNICO sitio de este archivo que
     * escribe está bajo `#[cfg(test)]` y vive en la carpeta temporal del
     * sistema. El código de producción de `import/` no escribe nada. */
    struct Fixture {
        root: PathBuf,
    }

    impl Fixture {
        fn new() -> Self {
            static N: AtomicUsize = AtomicUsize::new(0);
            let root = std::env::temp_dir().join(format!(
                "cyberview-plan-{}-{}",
                std::process::id(),
                N.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir_all(&root).unwrap();
            Self { root }
        }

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

    fn run(sources: &[PathBuf], dest: &Path) -> ImportPlan {
        plan(sources, dest, layout::DEFAULT_TEMPLATE, "plan-0".to_string())
    }

    #[test]
    fn a_file_with_no_conflict_is_new() {
        let fx = Fixture::new();
        let source = fx.file("card/DSC01234.JPG", 100);
        let dest = fx.root.join("out");

        let plan = run(&[source], &dest);

        assert_eq!(plan.entries.len(), 1);
        assert_eq!(plan.entries[0].status, ImportStatus::New);
        assert_eq!(plan.totals.new, 1);
        assert_eq!(plan.totals.bytes, 100);
    }

    /// Sin EXIF la fecha cae al mtime, así que el destino existe igual.
    #[test]
    fn the_destination_follows_the_template() {
        let fx = Fixture::new();
        let source = fx.file("card/DSC01234.JPG", 10);
        let dest = fx.root.join("out");

        let plan = run(&[source], &dest);
        let entry = &plan.entries[0];

        assert!(entry.destination.starts_with(&dest));
        assert!(entry.destination.ends_with("DSC01234.JPG"));
        assert!(
            entry.destination.to_string_lossy().contains("Photos"),
            "{:?}",
            entry.destination
        );
    }

    #[test]
    fn a_video_lands_in_its_own_folder() {
        let fx = Fixture::new();
        let source = fx.file("card/MAH00001.MP4", 10);

        let plan = run(&[source], &fx.root.join("out"));
        assert!(plan.entries[0].destination.to_string_lossy().contains("Videos"));
    }

    /// Mismo tamaño y mismo mtime: ya está importado. La UI no debería
    /// preguntar por esto.
    #[test]
    fn same_size_and_time_is_an_identical_duplicate() {
        let existing = ExistingFile { size: 100, modified: Some(1_700) };
        assert_eq!(
            classify(100, Some(1_700), Some(&existing)),
            ImportStatus::IdenticalDuplicate
        );
    }

    #[test]
    fn a_different_size_or_time_is_a_conflict() {
        let a = ExistingFile { size: 101, modified: Some(1_700) };
        assert_eq!(classify(100, Some(1_700), Some(&a)), ImportStatus::Conflict);

        let b = ExistingFile { size: 100, modified: Some(1_701) };
        assert_eq!(classify(100, Some(1_700), Some(&b)), ImportStatus::Conflict);
    }

    /// Dos ausencias de mtime no son una coincidencia. Tratarlas como
    /// iguales marcaría como duplicado algo que quizá no lo es, y el
    /// duplicado se preselecciona para SKIP — o sea, no se copiaría.
    #[test]
    fn two_missing_timestamps_do_not_count_as_a_match() {
        let existing = ExistingFile { size: 100, modified: None };
        assert_eq!(classify(100, None, Some(&existing)), ImportStatus::Conflict);
    }

    #[test]
    fn nothing_at_the_destination_is_new() {
        assert_eq!(classify(100, Some(1_700), None), ImportStatus::New);
    }

    /// El caso que el disco no delata: dos orígenes distintos que quieren
    /// el mismo destino. Sin esto, el segundo pisaría al primero durante
    /// la copia y el plan habría prometido "New" para los dos.
    #[test]
    fn two_sources_claiming_one_destination_collide() {
        let fx = Fixture::new();
        let a = fx.file("card-a/DSC01234.JPG", 10);
        let b = fx.file("card-b/DSC01234.JPG", 20);

        let plan = run(&[a, b], &fx.root.join("out"));

        assert_eq!(plan.entries.len(), 2);
        assert_eq!(plan.entries[0].status, ImportStatus::New);
        assert_eq!(plan.entries[1].status, ImportStatus::Conflict, "el segundo pisa");
        assert_eq!(plan.entries[0].destination, plan.entries[1].destination);
    }

    /// Un fallo por entrada no aborta el plan (`PLAN.md` §10).
    #[test]
    fn an_unreadable_source_is_skipped_and_the_rest_survive() {
        let fx = Fixture::new();
        let good = fx.file("card/DSC00001.JPG", 10);
        let missing = fx.root.join("card/no-existe.JPG");

        let plan = run(&[missing, good], &fx.root.join("out"));

        assert_eq!(plan.totals.skipped, 1);
        assert_eq!(plan.entries.len(), 1);
        assert_eq!(plan.totals.new, 1);
    }

    /// Un duplicado idéntico no se copia, así que no cuenta bytes: el
    /// total tiene que decir cuánto se va a mover de verdad.
    #[test]
    fn duplicates_do_not_add_to_the_byte_total() {
        let fx = Fixture::new();
        let source = fx.file("card/DSC01234.JPG", 500);
        let dest = fx.root.join("out");

        // Se planifica, se replica el destino con el mismo tamaño y
        // mtime, y se replanifica.
        let first = run(std::slice::from_ref(&source), &dest);
        let target = first.entries[0].destination.clone();
        fs::create_dir_all(target.parent().unwrap()).unwrap();
        fs::copy(&source, &target).unwrap();
        let mtime = fs::metadata(&source).unwrap().modified().unwrap();
        // Con permiso de escritura: un handle de solo lectura no puede
        // tocar el mtime y Windows contesta "Acceso denegado".
        fs::OpenOptions::new()
            .write(true)
            .open(&target)
            .unwrap()
            .set_modified(mtime)
            .unwrap();

        let second = run(&[source], &dest);

        assert_eq!(second.entries[0].status, ImportStatus::IdenticalDuplicate);
        assert_eq!(second.totals.duplicates, 1);
        assert_eq!(second.totals.bytes, 0, "un duplicado no se copia");
    }

    #[test]
    fn date_parts_reads_the_stamp_format_exif_produces() {
        assert_eq!(date_parts(Some("2012-09-14T10:30:00")), Some((2012, 9, 14)));
        assert_eq!(date_parts(Some("no es una fecha")), None);
        assert_eq!(date_parts(None), None);
    }

    #[test]
    fn an_empty_plan_reports_a_reason() {
        let fx = Fixture::new();
        let plan = run(&[], &fx.root.join("out"));

        assert!(plan.entries.is_empty());
        assert!(empty_reason(&plan).is_some());
    }
}
