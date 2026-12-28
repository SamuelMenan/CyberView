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

use crate::error::{CvError, CvResult};
use crate::filesystem::paths;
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
    /// Lo que queda libre en el disco de destino. `None` si no se sabe.
    pub free_bytes: Option<u64>,
    pub entries: Vec<ImportEntry>,
    pub totals: ImportTotals,
}

/// Quien espera el plan. Leer la fecha de miles de fotos desde una tarjeta
/// lenta puede ser un minuto: hay que poder ver que avanza, y pararlo.
pub trait PlanWatch {
    fn progress(&mut self, done: u64, total: u64);
    fn cancelled(&self) -> bool;
}

/// Nadie mira y nadie corta.
impl PlanWatch for () {
    fn progress(&mut self, _done: u64, _total: u64) {}
    fn cancelled(&self) -> bool {
        false
    }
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
    watch: &mut dyn PlanWatch,
) -> CvResult<ImportPlan> {
    let mut entries = Vec::with_capacity(sources.len());
    let mut totals = ImportTotals::default();

    /* Dos archivos distintos pueden querer el mismo destino: dos carpetas
     * de la misma tarjeta con `DSC01234.JPG`, que es lo que pasa cuando la
     * cámara da la vuelta al contador. El disco no lo delata porque todavía
     * no hay nada escrito, así que se lleva cuenta aparte.
     *
     * Por clave y no por `PathBuf`: para Windows `DSC1.JPG` y `dsc1.jpg`
     * son el mismo archivo. */
    let mut claimed: HashSet<String> = HashSet::new();
    let mut seen: HashSet<String> = HashSet::new();

    for (index, source) in sources.iter().enumerate() {
        if watch.cancelled() {
            return Err(CvError::Cancelled);
        }
        watch.progress(index as u64, sources.len() as u64);

        // El mismo archivo pedido dos veces se importa una.
        if !seen.insert(paths::key(source)) {
            continue;
        }

        let Some(mut entry) = describe(source, destination_root, template) else {
            totals.skipped += 1;
            continue;
        };

        if entry.status == ImportStatus::Conflict {
            point_to_existing_copy(&mut entry, &claimed);
        }

        if !claimed.insert(paths::key(&entry.destination)) {
            let Some(renamed) = give_own_name(entry, &mut claimed) else {
                totals.skipped += 1;
                continue;
            };
            entry = renamed;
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

    Ok(ImportPlan {
        id: plan_id,
        destination_root: destination_root.to_path_buf(),
        free_bytes: None,
        entries,
        totals,
    })
}

/// Dos fotos de la tarjeta que se llaman igual son **dos fotos**, y las dos
/// se importan: la segunda se queda con `DSC01234 (2).JPG`.
///
/// Antes salía como conflicto, y REPLACE hacía que la segunda borrara a la
/// primera, recién importada. No hay nada que preguntar aquí: un conflicto
/// es contra algo que el usuario ya tenía, y esto no lo es.
///
/// El hueco vale si está libre o si ya contiene este mismo archivo, que es
/// lo que se encuentra al importar la tarjeta por segunda vez.
fn give_own_name(mut entry: ImportEntry, claimed: &mut HashSet<String>) -> Option<ImportEntry> {
    for attempt in 2..=layout::MAX_KEEP_BOTH {
        let candidate = numbered(&entry.destination, attempt);
        if claimed.contains(&paths::key(&candidate)) {
            continue;
        }

        let existing = look_at(&candidate);
        let status = classify(entry.size, entry.modified, existing.as_ref());
        if status == ImportStatus::Conflict {
            continue;
        }

        claimed.insert(paths::key(&candidate));
        entry.destination = candidate;
        entry.existing = existing;
        entry.status = status;
        return Some(entry);
    }
    None
}

/// Si este archivo ya se importó con otro número, el plan apunta a esa copia
/// y no a la foto distinta que ocupa el nombre original.
fn point_to_existing_copy(entry: &mut ImportEntry, claimed: &HashSet<String>) {
    for attempt in 2..=layout::MAX_KEEP_BOTH {
        let candidate = numbered(&entry.destination, attempt);
        let Some(existing) = look_at(&candidate) else {
            return;
        };

        let status = classify(entry.size, entry.modified, Some(&existing));
        if status == ImportStatus::IdenticalDuplicate
            && !claimed.contains(&paths::key(&candidate))
        {
            entry.destination = candidate;
            entry.existing = Some(existing);
            entry.status = status;
            return;
        }
    }
}

/// El nombre del destino con su número, que puede no ser el de la cámara.
fn numbered(destination: &Path, attempt: u32) -> PathBuf {
    let name = destination.file_name().map(|name| name.to_string_lossy()).unwrap_or_default();
    destination.with_file_name(layout::keep_both_name(&name, attempt))
}

fn look_at(path: &Path) -> Option<ExistingFile> {
    std::fs::metadata(path)
        .ok()
        .map(|m| ExistingFile { size: m.len(), modified: paths::modified_ms(&m) })
}

/// `None` si el origen no se puede leer. No es un error del plan entero.
fn describe(source: &Path, root: &Path, template: &str) -> Option<ImportEntry> {
    let metadata = std::fs::metadata(source).ok()?;
    if !metadata.is_file() {
        return None;
    }

    let file_name = source.file_name()?.to_str()?.to_string();
    let modified = paths::modified_ms(&metadata);

    /* La fecha sale del EXIF y solo cae al mtime si no hay. Es lo que
     * hace que una foto de 2012 aterrice en 2012 y no en la carpeta de
     * hoy, que es el motivo entero de leer EXIF aquí. */
    let data = exif::read(source);
    let date = date_parts(data.taken_at.as_deref());
    let (year, month, day) = date.unwrap_or((1970, 1, 1));

    let context = LayoutContext {
        year,
        month,
        day,
        kind: formats::kind_for_path(source),
        camera: data.model.clone(),
    };
    let relative = layout::render(template, &context);

    /* El cinturón sobre los tirantes de `sanitize`. Si alguna vez una
     * ruta se saliera, aquí muere en vez de acabar en una copia. */
    if !layout::is_contained(&relative) {
        return None;
    }

    let destination =
        root.join(&relative).join(layout::render_name(template, &context, date.is_some(), &file_name));
    let existing = look_at(&destination);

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
    use crate::test_support::TempRoot;
    use std::fs;

    fn run(sources: &[PathBuf], dest: &Path) -> ImportPlan {
        plan(sources, dest, layout::DEFAULT_TEMPLATE, "plan-0".to_string(), &mut ()).unwrap()
    }

    /// La cámara volvió a empezar por el 1: dos días, dos `DSC1.JPG`.
    #[test]
    fn dated_names_keep_two_days_apart_and_are_recognised_again() {
        let fx = TempRoot::new("plan");
        let sources = [fx.sized("card/100/DSC1.JPG", 10), fx.sized("card/101/DSC1.JPG", 20)];
        for (path, days) in sources.iter().zip([15_000, 15_001]) {
            let time = std::time::UNIX_EPOCH + std::time::Duration::from_secs(days * 86_400 + 43_200);
            fs::File::options().write(true).open(path).unwrap().set_modified(time).unwrap();
        }
        let dest = fx.path().join("out");
        let go = || plan(&sources, &dest, "{date} {name}", "plan-0".into(), &mut ()).unwrap();

        let first = go();
        let names: Vec<_> =
            first.entries.iter().map(|e| e.destination.strip_prefix(&dest).unwrap().to_string_lossy().into_owned()).collect();
        assert_eq!(names, ["2011-01-26 DSC1.JPG", "2011-01-27 DSC1.JPG"]);
        assert_eq!(first.entries[0].file_name, "DSC1.JPG");

        for entry in &first.entries {
            crate::import::copier::copy_file(
                &entry.source, &entry.destination, crate::import::copier::Placement::KeepBoth, false,
                &std::sync::atomic::AtomicBool::new(false),
                &mut |_| {},
            ).unwrap();
        }
        assert_eq!(go().totals.duplicates, 2);
    }

    #[test]
    fn planning_reports_its_progress_and_stops_when_asked() {
        struct Impatient(Vec<(u64, u64)>);
        impl PlanWatch for Impatient {
            fn progress(&mut self, done: u64, total: u64) {
                self.0.push((done, total));
            }
            fn cancelled(&self) -> bool {
                self.0.len() == 2
            }
        }

        let fx = TempRoot::new("plan");
        let sources: Vec<_> = (0..5).map(|n| fx.sized(&format!("card/{n}.JPG"), 10)).collect();
        let mut watch = Impatient(Vec::new());

        let result = plan(&sources, &fx.path().join("out"), "{type}", "p".into(), &mut watch);

        assert!(matches!(result, Err(CvError::Cancelled)));
        assert_eq!(watch.0, [(0, 5), (1, 5)]);
    }

    #[test]
    fn a_file_with_no_conflict_is_new() {
        let fx = TempRoot::new("plan");
        let source = fx.sized("card/DSC01234.JPG", 100);
        let dest = fx.path().join("out");

        let plan = run(&[source], &dest);

        assert_eq!(plan.entries.len(), 1);
        assert_eq!(plan.entries[0].status, ImportStatus::New);
        assert_eq!(plan.totals.new, 1);
        assert_eq!(plan.totals.bytes, 100);
    }

    /// Sin EXIF la fecha cae al mtime, así que el destino existe igual.
    #[test]
    fn the_destination_follows_the_template() {
        let fx = TempRoot::new("plan");
        let source = fx.sized("card/DSC01234.JPG", 10);
        let dest = fx.path().join("out");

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
        let fx = TempRoot::new("plan");
        let source = fx.sized("card/MAH00001.MP4", 10);

        let plan = run(&[source], &fx.path().join("out"));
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

    /// C2 de la auditoría: dos carpetas de la tarjeta con el mismo nombre
    /// son dos fotos, y ninguna puede pisar a la otra.
    #[test]
    fn two_sources_with_one_name_get_a_destination_each() {
        let fx = TempRoot::new("plan");
        let a = fx.sized("100/DSC01234.JPG", 10);
        let b = fx.sized("101/DSC01234.JPG", 20);
        let c = fx.sized("102/dsc01234.jpg", 30);

        let plan = run(&[a, b, c], &fx.path().join("out"));

        assert!(plan.entries.iter().all(|e| e.status == ImportStatus::New));
        assert!(plan.entries[1].destination.ends_with("DSC01234 (2).JPG"));
        assert!(plan.entries[2].destination.ends_with("dsc01234 (3).jpg"), "C3: la caja no cuenta");
    }

    /// Importar dos veces la misma tarjeta no duplica las renombradas.
    #[test]
    fn a_second_import_recognises_the_renamed_ones() {
        let fx = TempRoot::new("plan");
        let sources = [fx.sized("100/DSC1.JPG", 10), fx.sized("101/DSC1.JPG", 20)];
        let out = fx.path().join("out");

        for entry in run(&sources, &out).entries {
            crate::import::copier::copy_file(
                &entry.source,
                &entry.destination,
                crate::import::copier::Placement::KeepBoth,
                false,
                &std::sync::atomic::AtomicBool::new(false),
                &mut |_| {},
            )
            .unwrap();
        }

        assert_eq!(run(&sources, &out).totals.duplicates, 2);
    }

    /// Reimportar solo una de dos fotos con el mismo nombre: su copia es la
    /// `(2)`. Si saliera como conflicto, REPLACE pisaría a la otra foto.
    #[test]
    fn a_photo_already_imported_under_another_name_is_a_duplicate() {
        let fx = TempRoot::new("plan");
        let sources = [fx.sized("100/DSC1.JPG", 10), fx.sized("101/DSC1.JPG", 20)];
        let out = fx.path().join("out");
        for entry in run(&sources, &out).entries {
            crate::import::copier::copy_file(
                &entry.source,
                &entry.destination,
                crate::import::copier::Placement::KeepBoth,
                false,
                &std::sync::atomic::AtomicBool::new(false),
                &mut |_| {},
            )
            .unwrap();
        }

        let plan = run(&sources[1..], &out);
        assert_eq!(plan.entries[0].status, ImportStatus::IdenticalDuplicate);
        assert!(plan.entries[0].destination.ends_with("DSC1 (2).JPG"));
    }

    #[test]
    fn the_same_source_twice_is_imported_once() {
        let fx = TempRoot::new("plan");
        let a = fx.sized("100/DSC1.JPG", 10);
        assert_eq!(run(&[a.clone(), a], &fx.path().join("out")).entries.len(), 1);
    }

    /// Un fallo por entrada no aborta el plan (`PLAN.md` §10).
    #[test]
    fn an_unreadable_source_is_skipped_and_the_rest_survive() {
        let fx = TempRoot::new("plan");
        let good = fx.sized("card/DSC00001.JPG", 10);
        let missing = fx.path().join("card/no-existe.JPG");

        let plan = run(&[missing, good], &fx.path().join("out"));

        assert_eq!(plan.totals.skipped, 1);
        assert_eq!(plan.entries.len(), 1);
        assert_eq!(plan.totals.new, 1);
    }

    /// Un duplicado idéntico no se copia, así que no cuenta bytes: el
    /// total tiene que decir cuánto se va a mover de verdad.
    #[test]
    fn duplicates_do_not_add_to_the_byte_total() {
        let fx = TempRoot::new("plan");
        let source = fx.sized("card/DSC01234.JPG", 500);
        let dest = fx.path().join("out");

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
        let fx = TempRoot::new("plan");
        let plan = run(&[], &fx.path().join("out"));

        assert!(plan.entries.is_empty());
        assert!(empty_reason(&plan).is_some());
    }
}
