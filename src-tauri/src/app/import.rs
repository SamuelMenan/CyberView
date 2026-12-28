//! Importar: planificar, comprobar y copiar.
//!
//! El plan se queda en Rust y a la página le viaja una copia para
//! enseñarla. `start` recibe un **id**, no rutas: si la página pudiera
//! mandar destinos, un fallo en ella bastaría para escribir donde no se
//! debe.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::time::Instant;

use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::app::awake::Awake;
use crate::app::events::Event;
use crate::app::jobs::Job;
use crate::app::PROGRESS_INTERVAL;
use crate::error::{CvError, CvResult};
use crate::filesystem::drives;
use crate::log;
use crate::import::copier::{FileOutcome, Resolution};
use crate::import::guard::SourceGuard;
use crate::import::planner::{self, ImportEntry, ImportPlan, ImportStatus, PlanWatch};
use crate::import::runner::{self, ImportSink, Progress};
use crate::import::{duplicates, layout};
use crate::library::identity;
use crate::state::AppState;

/// Calcula el plan y lo guarda. **No escribe nada.**
///
/// `request_id` lo pone quien pide: el plan todavía no existe, y hace falta
/// un nombre para contar cómo va y para cancelarlo.
pub fn plan(
    app: &AppHandle,
    request_id: &str,
    sources: &[PathBuf],
    destination: &Path,
    template: Option<&str>,
) -> CvResult<ImportPlan> {
    if sources.is_empty() {
        return Err(CvError::Unexpected { detail: Some("plan_import sin archivos".into()) });
    }

    let template = template.unwrap_or(layout::DEFAULT_TEMPLATE);
    let state = app.state::<AppState>();
    let job = state.plannings.begin(request_id).ok_or_else(|| CvError::Unexpected {
        detail: Some(format!("petición {request_id} repetida")),
    })?;
    let mut watch = Watcher { app, job: &job, last: Instant::now() };
    let mut plan =
        planner::plan(sources, destination, template, state.next_id("plan"), &mut watch)?;
    plan.free_bytes = drives::free_space(destination);

    /* Un plan sin entradas legibles no se guarda: dejaría un id válido
     * apuntando a la nada. */
    if let Some(error) = planner::empty_reason(&plan) {
        return Err(error);
    }

    ensure_not_the_source(&plan)?;
    state.plans.store(plan.clone());
    Ok(plan)
}

struct Watcher<'a> {
    app: &'a AppHandle,
    job: &'a Job,
    last: Instant,
}

impl PlanWatch for Watcher<'_> {
    fn progress(&mut self, done: u64, total: u64) {
        if self.last.elapsed() < PROGRESS_INTERVAL {
            return;
        }
        self.last = Instant::now();
        Event::ImportPlanning { request_id: self.job.id().to_string(), done, total }.emit(self.app);
    }

    fn cancelled(&self) -> bool {
        self.job.cancel_flag().load(Ordering::Relaxed)
    }
}

/// Se llama al planificar **y** justo antes de copiar: entre medias pueden
/// haber cambiado la tarjeta o una unión de carpetas.
fn ensure_not_the_source(plan: &ImportPlan) -> CvResult<()> {
    let removable: Vec<PathBuf> =
        drives::list().into_iter().filter(|d| d.removable).map(|d| d.mount).collect();

    SourceGuard::new(plan.entries.iter().map(|e| e.source.as_path()), &removable).check(plan)
}

/// Arranca la copia de un plan ya calculado.
pub fn start(
    app: AppHandle,
    plan_id: &str,
    resolutions: HashMap<String, Resolution>,
    verify: bool,
) -> CvResult<()> {
    let state = app.state::<AppState>();
    let plan = find_plan(&state, plan_id)?;
    ensure_not_the_source(&plan)?;

    let job = state.imports.begin(plan_id).ok_or_else(|| CvError::Unexpected {
        detail: Some(format!("plan {plan_id} ya en marcha")),
    })?;

    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _awake = Awake::hold();
        let mut sink = Reporter { app: &app, plan_id: job.id().to_string(), copied: Vec::new() };
        let summary = runner::run(&plan, &resolutions, verify, job.cancel_flag(), &mut sink);
        /* Lo que ya estaba allí cuenta como importado: es la misma foto. */
        let there = plan.entries.iter().filter(|entry| entry.status == ImportStatus::IdenticalDuplicate);
        let keys = std::mem::take(&mut sink.copied).into_iter().chain(there.map(identity_of));
        let noted = app.state::<AppState>().marks(&app).and_then(|marks| marks.note_imported(keys));
        if let Err(error) = noted {
            log::error("import", &error);
        }

        /* Un plan completo se gasta: volver a ejecutarlo solo podría pisar
         * lo que el usuario haya cambiado después. Uno cortado o con fallos
         * se guarda, porque reintentar tiene que poder usarlo. */
        if !summary.cancelled && summary.failed == 0 {
            app.state::<AppState>().plans.forget(&plan.id);
        }

        // Antes de avisar: quien reciba el aviso ya puede reintentar.
        drop(job);
        Event::ImportFinished { plan_id: plan.id, summary }.emit(&app);
    });

    Ok(())
}

struct Reporter<'a> {
    app: &'a AppHandle,
    plan_id: String,
    /// Las claves de lo copiado, para el historial.
    copied: Vec<String>,
}

fn identity_of(entry: &ImportEntry) -> String {
    identity::key(&source_name(entry), entry.size, entry.modified)
}

fn source_name(entry: &ImportEntry) -> String {
    entry.source.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default()
}

impl ImportSink for Reporter<'_> {
    fn file_done(&mut self, entry: &ImportEntry, outcome: FileOutcome) {
        if outcome == FileOutcome::Copied {
            self.copied.push(identity_of(entry));
        }
        let (plan_id, entry_id) = (self.plan_id.clone(), entry.id.clone());
        Event::ImportFile { plan_id, entry_id, outcome }.emit(self.app);
    }

    /* Sin estrangular, al revés que el escaneo: aquí hay un evento por
     * archivo copiado, y el ritmo ya lo pone el disco. */
    fn progress(&mut self, Progress { done, total, bytes, all_bytes }: Progress) {
        Event::ImportProgress { plan_id: self.plan_id.clone(), done, total, bytes, all_bytes }.emit(self.app);
    }

    fn error(&mut self, entry: &ImportEntry, error: CvError) {
        log::error("import", &error);
        Event::ImportError {
            plan_id: self.plan_id.clone(),
            entry_id: entry.id.clone(),
            file_name: entry.file_name.clone(),
            code: error.code(),
        }
        .emit(self.app);
    }
}

/// Lo que se sabe de una entrada después de mirarle el contenido.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Verification {
    pub id: String,
    pub identical: bool,
    /// Solo se miraron las puntas. La interfaz tiene que decirlo.
    pub sampled: bool,
}

/// El nivel 3 de `PLAN.md` §11, a petición del usuario.
///
/// Un archivo que ya no se puede leer sale sin veredicto y los demás
/// siguen: un fallo por entrada nunca se lleva la operación entera.
pub fn verify(state: &AppState, plan_id: &str, ids: &[String]) -> CvResult<Vec<Verification>> {
    let plan = find_plan(state, plan_id)?;
    let wanted: HashSet<&str> = ids.iter().map(String::as_str).collect();

    Ok(plan
        .entries
        .iter()
        .filter(|entry| wanted.contains(entry.id.as_str()))
        .filter_map(|entry| {
            let verdict = duplicates::compare(&entry.source, &entry.destination).ok()?;
            Some(Verification {
                id: entry.id.clone(),
                identical: verdict.identical,
                sampled: verdict.confidence == duplicates::Confidence::Sampled,
            })
        })
        .collect())
}

fn find_plan(state: &AppState, plan_id: &str) -> CvResult<ImportPlan> {
    state.plans.get(plan_id).ok_or_else(|| CvError::Unexpected {
        detail: Some(format!("plan {plan_id} desconocido")),
    })
}
