//! El contrato entre Rust y TypeScript.
//!
//! Los tipos del IPC están escritos dos veces, y el compilador de cada lado
//! solo ve el suyo. Aquí se leen los dos y se comparan.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use cyberview_lib::app::events::{self, Event};
use cyberview_lib::app::{cache::CacheReport, import::Verification, playable::PlayableJob};
use cyberview_lib::filesystem::{drives::Drive, scanner::{MediaItem, ScanTotals}};
use cyberview_lib::import::copier::FileOutcome;
use cyberview_lib::import::planner::{ExistingFile, ImportEntry, ImportPlan, ImportStatus, ImportTotals};
use cyberview_lib::import::runner::ImportSummary;
use cyberview_lib::library::details::{Details, ItemDetails};
use cyberview_lib::media::formats::{self, MediaKind};
use cyberview_lib::media::histogram;
use cyberview_lib::metadata::exif;
use serde::Serialize;

type Names = BTreeSet<String>;

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_path_buf()
}

/// Todo el TypeScript de producción, sin comentarios de bloque.
fn typescript() -> String {
    let mut all = String::new();
    for entry in walkdir::WalkDir::new(root().join("frontend/src")).into_iter().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.contains(".test.") || !(name.ends_with(".ts") || name.ends_with(".tsx")) {
            continue;
        }
        let text = fs::read_to_string(entry.path()).unwrap();
        let mut rest = text.as_str();
        while let Some(open) = rest.find("/*") {
            all.push_str(&rest[..open]);
            rest = rest[open..].find("*/").map_or("", |close| &rest[open + close + 2..]);
        }
        all.push_str(rest);
        all.push('\n');
    }
    all
}

/// Los textos entre comillas que cumplen `keep`.
fn quoted(text: &str, keep: impl Fn(&str) -> bool) -> Names {
    text.lines().flat_map(|l| l.split('"').skip(1).step_by(2)).filter(|s| keep(s)).map(str::to_owned).collect()
}

/// Los campos de `interface Name { … }`.
fn fields_of(ts: &str, name: &str) -> Names {
    let start = ts.find(&format!("interface {name} {{")).unwrap_or_else(|| panic!("falta {name}"));
    let body = &ts[start..];
    let body = &body[body.find('{').unwrap() + 1..body.find("\n}").unwrap()];
    body.lines()
        .filter_map(|line| line.trim().split_once(':'))
        .map(|(field, _)| field.trim_end_matches('?').to_string())
        .filter(|field| field.chars().all(char::is_alphanumeric))
        .collect()
}

fn keys(value: &impl Serialize) -> Names {
    serde_json::to_value(value).unwrap().as_object().unwrap().keys().cloned().collect()
}

#[test]
fn every_event_has_the_same_name_on_both_sides() {
    let ours: Names = events::ALL.iter().map(|s| s.to_string()).collect();
    let theirs = quoted(&typescript(), |s| {
        s.split_once(':').is_some_and(|(kind, name)| {
            ["scan", "import", "playable", "drives", "window"].contains(&kind)
                && name.chars().all(|c| c.is_ascii_lowercase())
        })
    });
    assert_eq!(ours, theirs);
}

#[test]
fn every_command_the_page_calls_exists_and_is_used() {
    let lib = fs::read_to_string(root().join("src-tauri/src/lib.rs")).unwrap();
    let ours: Names = lib
        .lines()
        .filter_map(|l| l.trim().strip_prefix("commands::"))
        .filter_map(|l| l.trim_end_matches(',').split("::").nth(1))
        .map(str::to_owned)
        .collect();

    let ts = typescript();
    let theirs: Names = ts
        .split("invoke")
        .skip(1)
        .filter_map(|after| {
            let call = &after[..after.find(')')?];
            let (generic, args) = call.split_once('(')?;
            (generic.is_empty() || generic.starts_with('<')).then_some(args)
        })
        .filter_map(|args| args.trim().strip_prefix('"')?.split('"').next())
        .map(str::to_owned)
        .collect();

    assert_eq!(ours, theirs);
}

#[test]
fn the_types_have_the_same_fields() {
    let ts = typescript();
    let path = PathBuf::from("x");
    let item = MediaItem {
        id: String::new(),
        path: path.clone(),
        file_name: String::new(),
        size: 0,
        modified: None,
        kind: MediaKind::Image,
        rating: 0,
        turns: 0,
        imported: false,
    };
    let details = ItemDetails::new(String::new(), Details::default());
    let entry = ImportEntry {
        id: String::new(),
        source: path.clone(),
        destination: path.clone(),
        file_name: String::new(),
        size: 0,
        modified: None,
        status: ImportStatus::New,
        existing: None,
    };
    let plan = ImportPlan {
        id: String::new(),
        destination_root: path.clone(),
        free_bytes: None,
        entries: vec![],
        totals: ImportTotals::default(),
    };
    let drive =
        Drive { mount: path, label: None, total: 0, available: 0, removable: true, has_dcim: true };

    for (name, ours) in [
        ("MediaItem", keys(&item)),
        ("ItemDetails", keys(&details)),
        ("Histogram", keys(&histogram::of(&image::RgbImage::new(1, 1)))),
        ("ScanTotals", keys(&ScanTotals::default())),
        ("SupportedFormats", keys(&formats::supported_formats())),
        ("Drive", keys(&drive)),
        ("ImportEntry", keys(&entry)),
        ("ExistingFile", keys(&ExistingFile { size: 0, modified: None })),
        ("ImportTotals", keys(&ImportTotals::default())),
        ("ImportPlan", keys(&plan)),
        ("ImportSummary", keys(&ImportSummary::default())),
        ("ExifData", keys(&exif::read(Path::new("no-existe.jpg")))),
        ("CacheReport", keys(&CacheReport { thumbs: 0, thumbs_budget: 0 })),
        ("PlayableJob", keys(&PlayableJob { job_id: String::new(), path: None })),
        (
            "Verification",
            keys(&Verification { id: String::new(), identical: true, sampled: false }),
        ),
        (
            "ImportFile",
            keys(&Event::ImportFile {
                plan_id: String::new(),
                entry_id: String::new(),
                outcome: FileOutcome::Copied,
            }),
        ),
        (
            "ImportProgress",
            keys(&Event::ImportProgress { plan_id: String::new(), done: 0, total: 0, bytes: 0, all_bytes: 0 }),
        ),
        (
            "ImportError",
            keys(&Event::ImportError {
                plan_id: String::new(),
                entry_id: String::new(),
                file_name: String::new(),
                code: "",
            }),
        ),
    ] {
        assert_eq!(ours, fields_of(&ts, name), "{name}");
    }
}
