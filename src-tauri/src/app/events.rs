//! Todo lo que el backend le cuenta a la página sin que se lo pregunte.
//!
//! Los nombres y los campos son un contrato con `src/types/`. Están juntos
//! para que se vea entero y para que `tests/contract.rs` lo compruebe.

use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::filesystem::drives::Drive;
use crate::filesystem::scanner::{MediaItem, ScanTotals};
use crate::import::copier::FileOutcome;
use crate::import::runner::ImportSummary;
use crate::library::details::ItemDetails;

pub const ALL: [&str; 17] = [
    "scan:started",
    "scan:batch",
    "scan:progress",
    "scan:finished",
    "scan:camera",
    "scan:details",
    "scan:error",
    "import:planning",
    "import:file",
    "import:progress",
    "import:error",
    "import:finished",
    "playable:progress",
    "playable:ready",
    "playable:error",
    "drives:changed",
    "window:busy",
];

#[derive(Serialize, Clone)]
#[serde(untagged, rename_all_fields = "camelCase")]
pub enum Event {
    ScanStarted { scan_id: String, root: PathBuf },
    ScanBatch { scan_id: String, items: Vec<MediaItem> },
    ScanProgress { scan_id: String, dirs: u64, files: u64, bytes: u64 },
    ScanFinished { scan_id: String, totals: ScanTotals },
    /// `None` no es un fallo: `SPEC.md` §27 manda enseñar `SD CARD` cuando
    /// no se sabe, y **no inventar** detección de hardware.
    ScanCamera { scan_id: String, model: Option<String> },
    /// Fechas, medidas y duraciones, por tandas.
    ScanDetails { scan_id: String, items: Vec<ItemDetails>, done: bool },
    /// Va el código y no la frase: se emite una vez por entrada ilegible.
    ScanError { scan_id: String, path: Option<PathBuf>, code: &'static str },

    ImportPlanning { request_id: String, done: u64, total: u64 },
    ImportFile { plan_id: String, entry_id: String, outcome: FileOutcome },
    ImportProgress { plan_id: String, done: u64, total: u64, bytes: u64, all_bytes: u64 },
    ImportError { plan_id: String, entry_id: String, file_name: String, code: &'static str },
    ImportFinished { plan_id: String, summary: ImportSummary },

    /// `fraction` va de 0 a 1.
    PlayableProgress { job_id: String, fraction: f64 },
    PlayableReady { job_id: String, path: String },
    /// `detail` lleva el paso y el HRESULT **solo en desarrollo**. Lo lee la
    /// sonda `Ctrl+Shift+M`; el visor sigue enseñando su frase.
    PlayableError { job_id: String, code: &'static str, detail: Option<String> },

    DrivesChanged { drives: Vec<Drive> },

    /// Se quiso cerrar con una copia en marcha.
    WindowBusy {},
}

impl Event {
    pub fn name(&self) -> &'static str {
        match self {
            Self::ScanStarted { .. } => "scan:started",
            Self::ScanBatch { .. } => "scan:batch",
            Self::ScanProgress { .. } => "scan:progress",
            Self::ScanFinished { .. } => "scan:finished",
            Self::ScanCamera { .. } => "scan:camera",
            Self::ScanDetails { .. } => "scan:details",
            Self::ScanError { .. } => "scan:error",
            Self::ImportPlanning { .. } => "import:planning",
            Self::ImportFile { .. } => "import:file",
            Self::ImportProgress { .. } => "import:progress",
            Self::ImportError { .. } => "import:error",
            Self::ImportFinished { .. } => "import:finished",
            Self::PlayableProgress { .. } => "playable:progress",
            Self::PlayableReady { .. } => "playable:ready",
            Self::PlayableError { .. } => "playable:error",
            Self::DrivesChanged { .. } => "drives:changed",
            Self::WindowBusy {} => "window:busy",
        }
    }

    /// Que no llegue solo pasa si la ventana se está cerrando, y entonces no
    /// hay a quién contárselo.
    pub fn emit(self, app: &AppHandle) {
        let _ = app.emit(self.name(), self);
    }
}
