//! `AGENTS.md`: la tarjeta es de solo lectura.
//!
//! Dos comprobaciones: que una importación entera no cambia ni un byte del
//! origen, y que el código que sabe escribir en disco no se extiende a
//! archivos nuevos sin que alguien lo decida.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::SystemTime;

use cyberview_lib::error::CvError;
use cyberview_lib::import::copier::{FileOutcome, Resolution};
use cyberview_lib::import::planner::{self, ImportEntry};
use cyberview_lib::import::runner::{self, ImportSink};

/// Los únicos que pueden escribir, y dónde lo hacen.
const WRITERS: [&str; 6] = [
    "cache/playable.rs", // la caché
    "cache/purge.rs",    // la caché
    "cache/store.rs",    // la caché
    "import/copier.rs",  // el destino de la importación
    "library/file.rs",   // los datos de la aplicación y la carpeta Imágenes
    "log.rs",            // el registro, en los datos de la aplicación
];

const WRITE_CALLS: [&str; 14] = [
    "fs::write",
    "fs::rename",
    "fs::copy",
    "remove_file",
    "remove_dir",
    "create_dir",
    "File::create",
    "OpenOptions",
    "set_permissions",
    "set_modified",
    "hard_link",
    "MoveFile",
    "DeleteFile",
    "SHFileOperation",
];

#[test]
fn only_the_known_files_can_write_to_disk() {
    let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut found = BTreeSet::new();

    for file in walkdir::WalkDir::new(&src).into_iter().flatten() {
        let name = file.path().strip_prefix(&src).unwrap().to_string_lossy().replace('\\', "/");
        if !name.ends_with(".rs") || name.ends_with("tests.rs") || name == "test_support.rs" {
            continue;
        }
        let text = fs::read_to_string(file.path()).unwrap();
        let code = text.split("mod tests {").next().unwrap();
        let writes = code
            .lines()
            .filter(|line| !line.trim_start().starts_with("//"))
            .any(|line| WRITE_CALLS.iter().any(|call| line.contains(call)));
        if writes {
            found.insert(name);
        }
    }

    assert_eq!(found, WRITERS.iter().map(|s| s.to_string()).collect::<BTreeSet<_>>());
}

struct Silent;

impl ImportSink for Silent {
    fn file_done(&mut self, _: &ImportEntry, _: FileOutcome) {}
    fn progress(&mut self, _: u64, _: u64, _: u64) {}
    fn error(&mut self, _: &ImportEntry, _: CvError) {}
}

type Snapshot = BTreeMap<PathBuf, (Vec<u8>, SystemTime, bool)>;

fn snapshot(root: &Path) -> Snapshot {
    walkdir::WalkDir::new(root)
        .into_iter()
        .flatten()
        .filter(|e| e.file_type().is_file())
        .map(|e| {
            let meta = e.metadata().unwrap();
            let state = (
                fs::read(e.path()).unwrap(),
                meta.modified().unwrap(),
                meta.permissions().readonly(),
            );
            (e.into_path(), state)
        })
        .collect()
}

#[test]
fn a_whole_import_leaves_the_card_exactly_as_it_was() {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("card-{}", std::process::id()));
    let (card, out) = (root.join("card"), root.join("out"));
    let names = ["100/A.JPG", "101/A.JPG", "100/B.JPG", "100/M.AVI"];
    let sources: Vec<PathBuf> = names.iter().map(|n| card.join(n)).collect();
    for (n, path) in sources.iter().enumerate() {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, vec![n as u8; 100 + n]).unwrap();
    }
    let set_protected = |on: bool| {
        let mut permissions = fs::metadata(&sources[2]).unwrap().permissions();
        permissions.set_readonly(on);
        fs::set_permissions(&sources[2], permissions).unwrap();
    };
    set_protected(true);
    let before = snapshot(&card);

    // Tres pasadas, una por cada respuesta posible a un conflicto.
    for resolution in [Resolution::Replace, Resolution::KeepBoth, Resolution::Skip] {
        let plan = planner::plan(&sources, &out, "{type}", "p".into(), &mut ()).unwrap();
        let answers: HashMap<_, _> =
            plan.entries.iter().map(|e| (e.id.clone(), resolution)).collect();
        let summary = runner::run(&plan, &answers, true, &AtomicBool::new(false), &mut Silent);
        assert_eq!(summary.failed, 0);
    }

    let after = snapshot(&card);
    let copied: BTreeSet<Vec<u8>> = snapshot(&out).into_values().map(|(bytes, ..)| bytes).collect();
    set_protected(false);
    fs::remove_dir_all(&root).unwrap();

    assert_eq!(before, after, "la importación cambió la tarjeta");
    assert_eq!(copied.len(), 4, "falta alguna foto en el destino");
}
