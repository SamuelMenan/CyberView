//! Recorrer un plan y aplicarlo. La parte que decide **qué** se copia.
//!
//! Separado de `copier` a propósito: allí vive cómo se copia un archivo
//! con seguridad, aquí cuál y por qué. Y separado de Tauri, como el
//! escáner, con un [`ImportSink`] que la capa de comandos convierte en
//! eventos y las pruebas en un `Vec`.
//!
//! # Un fallo por archivo no aborta
//!
//! `PLAN.md` §10: si tres archivos fallan por sectores malos, los otros
//! 339 se copian y el resumen lo dice. Por eso [`run`] no devuelve
//! `Result` — no hay un fallo global, solo fallos parciales que ya
//! viajaron por el sink.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;

use crate::error::CvError;
use crate::filesystem::paths;
use crate::import::copier::{self, FileOutcome, Placement, Resolution};
use crate::import::layout;
use crate::import::planner::{ImportEntry, ImportPlan, ImportStatus};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub copied: u64,
    pub skipped: u64,
    pub failed: u64,
    /// Bytes efectivamente copiados, no los planeados.
    pub bytes: u64,
    pub cancelled: bool,
}

/// Por dónde va la copia.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Progress {
    pub done: u64,
    pub total: u64,
    pub bytes: u64,
    /// Lo que se va a copiar en total: sin lo que se salta ni lo que falló.
    pub all_bytes: u64,
}

pub trait ImportSink {
    fn file_done(&mut self, entry: &ImportEntry, outcome: FileOutcome);
    fn progress(&mut self, progress: Progress);
    /// Un archivo que falló. **No aborta**: el bucle sigue.
    fn error(&mut self, entry: &ImportEntry, error: CvError);
}

/// Qué hacer con una entrada, según su estado y lo que dijo la interfaz.
///
/// **El valor por defecto de un conflicto es SKIP**, y es la decisión más
/// importante del módulo. Si la interfaz no dijo nada sobre un conflicto
/// —se le olvidó, llegó una entrada nueva, el plan cambió— lo que NO
/// puede pasar es sobrescribir. Un archivo que no se copia se vuelve a
/// copiar mañana; uno que se sobrescribe sin querer no vuelve.
fn decide(entry: &ImportEntry, resolutions: &HashMap<String, Resolution>) -> Resolution {
    match entry.status {
        /* No había nada en el destino AL PLANIFICAR. Si mientras tanto
         * apareció algo, es del usuario: se conservan los dos. */
        ImportStatus::New => Resolution::KeepBoth,
        ImportStatus::Conflict | ImportStatus::IdenticalDuplicate => resolutions
            .get(&entry.id)
            .copied()
            .unwrap_or(Resolution::Skip),
    }
}

/// ¿Está ya en su sitio este mismo archivo, de una pasada anterior?
///
/// Reintentar un plan cortado no puede volver a copiar lo que ya copió. Con
/// una resolución KEEP BOTH el nombre original no cuenta: el usuario lo vio
/// ocupado y pidió otra copia igualmente.
fn already_there(entry: &ImportEntry) -> bool {
    let matches = |path: &std::path::Path| {
        std::fs::metadata(path).is_ok_and(|m| {
            m.len() == entry.size
                && entry.modified.is_some()
                && paths::modified_ms(&m) == entry.modified
        })
    };

    if entry.status == ImportStatus::New && matches(&entry.destination) {
        return true;
    }

    let Some(name) = entry.destination.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    (2..=layout::MAX_KEEP_BOTH)
        .map(|n| entry.destination.with_file_name(layout::keep_both_name(name, n)))
        .take_while(|path| path.exists())
        .any(|path| matches(&path))
}

/// Aplica el plan.
pub fn run(
    plan: &ImportPlan,
    resolutions: &HashMap<String, Resolution>,
    verify: bool,
    cancel: &AtomicBool,
    sink: &mut impl ImportSink,
) -> ImportSummary {
    let mut summary = ImportSummary::default();
    let total = plan.entries.len() as u64;
    let mut done = 0u64;
    let mut all_bytes: u64 =
        plan.entries.iter().filter(|e| decide(e, resolutions) != Resolution::Skip).map(|e| e.size).sum();

    for entry in &plan.entries {
        if cancel.load(Ordering::Relaxed) {
            summary.cancelled = true;
            break;
        }

        let resolution = decide(entry, resolutions);

        let skip = match resolution {
            Resolution::Skip => true,
            Resolution::KeepBoth => already_there(entry),
            Resolution::Replace => false,
        };

        if skip {
            if resolution != Resolution::Skip {
                all_bytes -= entry.size;
            }
            summary.skipped += 1;
            done += 1;
            sink.file_done(entry, FileOutcome::Skipped);
            sink.progress(Progress { done, total, bytes: summary.bytes, all_bytes });
            continue;
        }

        let placement = match resolution {
            Resolution::Replace => Placement::Replace,
            _ => Placement::KeepBoth,
        };

        let outcome = copier::copy_file(&entry.source, &entry.destination, placement, verify, cancel, &mut |written| {
            sink.progress(Progress { done, total, bytes: summary.bytes + written, all_bytes });
        });

        match outcome {
            Ok(_) => {
                summary.copied += 1;
                summary.bytes += entry.size;
                sink.file_done(entry, FileOutcome::Copied);
            }
            // Cancelar a media copia no es un archivo que falló.
            Err(CvError::Cancelled) => {
                summary.cancelled = true;
                break;
            }
            Err(error) => {
                summary.failed += 1;
                all_bytes -= entry.size;
                sink.error(entry, error);
                sink.file_done(entry, FileOutcome::Failed);
            }
        }

        done += 1;
        sink.progress(Progress { done, total, bytes: summary.bytes, all_bytes });
    }

    summary
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempRoot;
    use crate::import::planner::ImportTotals;
    use std::fs;
    use std::path::PathBuf;

    #[derive(Default)]
    struct Recorder {
        done: Vec<(String, FileOutcome)>,
        errors: Vec<String>,
        progress: Vec<Progress>,
    }

    impl ImportSink for Recorder {
        fn file_done(&mut self, entry: &ImportEntry, outcome: FileOutcome) {
            self.done.push((entry.id.clone(), outcome));
        }
        fn progress(&mut self, progress: Progress) {
            self.progress.push(progress);
        }
        fn error(&mut self, entry: &ImportEntry, _error: CvError) {
            self.errors.push(entry.id.clone());
        }
    }

    fn entry(id: &str, source: PathBuf, destination: PathBuf, status: ImportStatus) -> ImportEntry {
        let size = fs::metadata(&source).map(|m| m.len()).unwrap_or(0);
        ImportEntry {
            id: id.to_string(),
            source,
            destination,
            file_name: "DSC01234.JPG".to_string(),
            size,
            modified: None,
            status,
            existing: None,
        }
    }

    fn plan_of(entries: Vec<ImportEntry>, root: PathBuf) -> ImportPlan {
        ImportPlan {
            id: "plan-0".to_string(),
            destination_root: root,
            free_bytes: None,
            entries,
            totals: ImportTotals::default(),
        }
    }

    fn go(plan: &ImportPlan, res: &HashMap<String, Resolution>) -> (ImportSummary, Recorder) {
        let mut rec = Recorder::default();
        let summary = run(plan, res, true, &AtomicBool::new(false), &mut rec);
        (summary, rec)
    }

    #[test]
    fn the_bytes_reach_the_total_whatever_was_skipped_or_failed() {
        let fx = TempRoot::new("run");
        let copied = fx.file("card/A.JPG", b"cuatro");
        let conflict = fx.file("card/B.JPG", b"conflicto");
        let there = fx.file("out/B.JPG", b"otra cosa");
        let mut lost = entry("lost", fx.path().join("card/NO.JPG"), fx.path().join("out/NO.JPG"), ImportStatus::New);
        lost.size = 50;
        let plan = plan_of(vec![
            entry("a", copied, fx.path().join("out/A.JPG"), ImportStatus::New),
            entry("b", conflict, there, ImportStatus::Conflict),
            lost,
        ], fx.path().to_path_buf());

        let (_, rec) = go(&plan, &HashMap::new());
        assert_eq!(rec.progress.first().unwrap(), &Progress { done: 1, total: 3, bytes: 6, all_bytes: 56 });
        assert_eq!(rec.progress.last().unwrap(), &Progress { done: 3, total: 3, bytes: 6, all_bytes: 6 });
    }

    #[test]
    fn a_new_file_is_copied() {
        let fx = TempRoot::new("run");
        let source = fx.file("card/DSC01234.JPG", b"foto");
        let dest = fx.path().join("out/DSC01234.JPG");
        let plan = plan_of(
            vec![entry("a", source, dest.clone(), ImportStatus::New)],
            fx.path().join("out"),
        );

        let (summary, rec) = go(&plan, &HashMap::new());

        assert_eq!(summary.copied, 1);
        assert_eq!(summary.bytes, 4);
        assert_eq!(fs::read(&dest).unwrap(), b"foto");
        assert_eq!(rec.done, vec![("a".into(), FileOutcome::Copied)]);
    }

    /// **La decisión más importante del módulo.** Un conflicto sin
    /// resolución NO se sobrescribe. Un archivo que no se copia se copia
    /// mañana; uno sobrescrito sin querer no vuelve.
    #[test]
    fn an_unresolved_conflict_is_never_overwritten() {
        let fx = TempRoot::new("run");
        let source = fx.file("card/DSC01234.JPG", b"nuevo");
        let dest = fx.file("out/DSC01234.JPG", b"el que ya estaba");

        let plan = plan_of(
            vec![entry("a", source, dest.clone(), ImportStatus::Conflict)],
            fx.path().join("out"),
        );

        let (summary, _) = go(&plan, &HashMap::new());

        assert_eq!(summary.skipped, 1);
        assert_eq!(summary.copied, 0);
        assert_eq!(fs::read(&dest).unwrap(), b"el que ya estaba", "¡lo pisó!");
    }

    #[test]
    fn replace_overwrites_when_asked() {
        let fx = TempRoot::new("run");
        let source = fx.file("card/DSC01234.JPG", b"nuevo");
        let dest = fx.file("out/DSC01234.JPG", b"viejo");

        let plan = plan_of(
            vec![entry("a", source, dest.clone(), ImportStatus::Conflict)],
            fx.path().join("out"),
        );
        let res = HashMap::from([("a".to_string(), Resolution::Replace)]);

        let (summary, _) = go(&plan, &res);

        assert_eq!(summary.copied, 1);
        assert_eq!(fs::read(&dest).unwrap(), b"nuevo");
    }

    #[test]
    fn keep_both_writes_beside_the_original() {
        let fx = TempRoot::new("run");
        let source = fx.file("card/DSC01234.JPG", b"nuevo");
        let dest = fx.file("out/DSC01234.JPG", b"viejo");

        let plan = plan_of(
            vec![entry("a", source, dest.clone(), ImportStatus::Conflict)],
            fx.path().join("out"),
        );
        let res = HashMap::from([("a".to_string(), Resolution::KeepBoth)]);

        let (summary, _) = go(&plan, &res);

        assert_eq!(summary.copied, 1);
        assert_eq!(fs::read(&dest).unwrap(), b"viejo", "el original no se toca");
        assert_eq!(
            fs::read(fx.path().join("out/DSC01234 (2).JPG")).unwrap(),
            b"nuevo"
        );
    }

    /// C4 de la auditoría: el plan dijo "nuevo", pero entre tanto apareció
    /// un archivo con ese nombre. Se conservan los dos.
    #[test]
    fn a_file_that_appeared_after_planning_is_never_overwritten() {
        let fx = TempRoot::new("run");
        let source = fx.file("card/A.JPG", b"de la tarjeta");
        let dest = fx.file("out/A.JPG", b"del usuario");
        let plan = plan_of(
            vec![entry("a", source, dest.clone(), ImportStatus::New)],
            fx.path().join("out"),
        );

        let (summary, _) = go(&plan, &HashMap::new());

        assert_eq!(summary.copied, 1);
        assert_eq!(fs::read(&dest).unwrap(), b"del usuario");
        assert_eq!(fs::read(fx.path().join("out/A (2).JPG")).unwrap(), b"de la tarjeta");
    }

    /// Reintentar un plan no repite lo que ya está hecho.
    #[test]
    fn running_a_plan_twice_copies_nothing_the_second_time() {
        let fx = TempRoot::new("run");
        let out = fx.path().join("out");
        let mut fresh = entry("a", fx.file("card/A.JPG", b"a"), out.join("A.JPG"), ImportStatus::New);
        fresh.modified = paths::modified_ms(&fs::metadata(&fresh.source).unwrap());
        let mut both = entry(
            "b",
            fx.file("card/B.JPG", b"b"),
            fx.file("out/B.JPG", b"otra"),
            ImportStatus::Conflict,
        );
        both.modified = paths::modified_ms(&fs::metadata(&both.source).unwrap());
        let plan = plan_of(vec![fresh, both], out.clone());
        let res = HashMap::from([("b".to_string(), Resolution::KeepBoth)]);

        assert_eq!(go(&plan, &res).0.copied, 2);
        let (second, _) = go(&plan, &res);

        assert_eq!((second.copied, second.skipped), (0, 2));
        assert_eq!(fs::read_dir(&out).unwrap().count(), 3);
    }

    /// Un duplicado idéntico se salta sin preguntar: es el mismo archivo.
    #[test]
    fn an_identical_duplicate_defaults_to_skip() {
        let fx = TempRoot::new("run");
        let source = fx.file("card/DSC01234.JPG", b"foto");
        let dest = fx.file("out/DSC01234.JPG", b"foto");

        let plan = plan_of(
            vec![entry("a", source, dest, ImportStatus::IdenticalDuplicate)],
            fx.path().join("out"),
        );

        let (summary, _) = go(&plan, &HashMap::new());
        assert_eq!(summary.skipped, 1);
    }

    /// `PLAN.md` §10: tres fallan, los otros se copian igual.
    #[test]
    fn one_failure_does_not_stop_the_rest() {
        let fx = TempRoot::new("run");
        let good_a = fx.file("card/A.JPG", b"a");
        let good_b = fx.file("card/B.JPG", b"b");
        let missing = fx.path().join("card/no-existe.JPG");

        let out = fx.path().join("out");
        let plan = plan_of(
            vec![
                entry("a", good_a, out.join("A.JPG"), ImportStatus::New),
                entry("bad", missing, out.join("X.JPG"), ImportStatus::New),
                entry("b", good_b, out.join("B.JPG"), ImportStatus::New),
            ],
            out.clone(),
        );

        let (summary, rec) = go(&plan, &HashMap::new());

        assert_eq!(summary.copied, 2, "los buenos siguen copiándose");
        assert_eq!(summary.failed, 1);
        assert_eq!(rec.errors, vec!["bad".to_string()]);
        assert!(out.join("A.JPG").exists());
        assert!(out.join("B.JPG").exists());
    }

    /// El invariante otra vez, al nivel del bucle: nada de lo que hay en
    /// la tarjeta desaparece, pase lo que pase.
    #[test]
    fn no_source_is_ever_removed() {
        let fx = TempRoot::new("run");
        let sources = [
            fx.file("card/A.JPG", b"a"),
            fx.file("card/B.JPG", b"b"),
            fx.file("card/C.JPG", b"c"),
        ];
        let out = fx.path().join("out");

        let plan = plan_of(
            vec![
                entry("a", sources[0].clone(), out.join("A.JPG"), ImportStatus::New),
                entry("b", sources[1].clone(), out.join("B.JPG"), ImportStatus::Conflict),
                entry("c", sources[2].clone(), out.join("C.JPG"), ImportStatus::IdenticalDuplicate),
            ],
            out,
        );

        go(&plan, &HashMap::from([("b".to_string(), Resolution::Replace)]));

        for source in &sources {
            assert!(source.exists(), "desapareció {source:?}");
        }
    }

    #[test]
    fn cancelling_stops_the_run_and_says_so() {
        let fx = TempRoot::new("run");
        let source = fx.file("card/A.JPG", b"a");
        let out = fx.path().join("out");
        let plan = plan_of(
            vec![
                entry("a", source.clone(), out.join("A.JPG"), ImportStatus::New),
                entry("b", source, out.join("B.JPG"), ImportStatus::New),
            ],
            out.clone(),
        );

        let mut rec = Recorder::default();
        let summary = run(&plan, &HashMap::new(), false, &AtomicBool::new(true), &mut rec);

        assert!(summary.cancelled);
        assert_eq!(summary.copied, 0);
        assert!(!out.join("A.JPG").exists());
    }

    #[test]
    fn progress_is_reported_once_per_entry() {
        let fx = TempRoot::new("run");
        let out = fx.path().join("out");
        let plan = plan_of(
            vec![
                entry("a", fx.file("card/A.JPG", b"a"), out.join("A.JPG"), ImportStatus::New),
                entry("b", fx.file("card/B.JPG", b"b"), out.join("B.JPG"), ImportStatus::New),
            ],
            out,
        );

        let (_, rec) = go(&plan, &HashMap::new());
        assert_eq!(rec.progress.len(), 2);
    }

    #[test]
    fn a_new_entry_ignores_any_resolution_sent_for_it() {
        // Nada que resolver: no hay nada en el destino que proteger.
        let fx = TempRoot::new("run");
        let source = fx.file("card/A.JPG", b"a");
        let dest = fx.path().join("out/A.JPG");
        let plan = plan_of(
            vec![entry("a", source, dest.clone(), ImportStatus::New)],
            fx.path().join("out"),
        );

        let res = HashMap::from([("a".to_string(), Resolution::Skip)]);
        let (summary, _) = go(&plan, &res);

        assert_eq!(summary.copied, 1, "un archivo nuevo se copia igual");
        assert!(dest.exists());
    }
}
