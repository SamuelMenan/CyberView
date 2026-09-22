//! `plan_import` y `default_destination`.
//!
//! **Aquí no se escribe nada.** `plan_import` calcula y guarda el plan;
//! ejecutarlo es otro comando que todavía no existe.
//!
//! El plan se queda en Rust y al frontend le viaja una copia para
//! enseñarla. Cuando llegue `execute_import`, recibirá un id y unas
//! resoluciones — nunca rutas de destino. Si el otro lado pudiera mandar
//! rutas, un bug en la página bastaría para escribir donde no se debe.

use std::path::PathBuf;

use tauri::{Manager, State};

use crate::error::{CvError, CvResult};
use crate::import::duplicates;
use crate::import::layout;
use crate::import::planner::{self, ImportPlan};
use crate::state::AppState;

/// `Pictures/CyberView`, la sugerencia de `PLAN.md` §10.
///
/// Solo se propone: el usuario elige. Si el sistema no da la carpeta de
/// imágenes se devuelve un error en vez de inventar una ruta, porque
/// escribir fotos en un sitio que el usuario no reconoce es peor que
/// pedirle que la elija.
#[tauri::command]
pub fn default_destination(app: tauri::AppHandle) -> CvResult<PathBuf> {
    app.path()
        .picture_dir()
        .map(|dir| dir.join("CyberView"))
        .map_err(|_| CvError::Unexpected {
            detail: Some("no hay carpeta de imágenes en este sistema".into()),
        })
}

#[tauri::command]
pub fn plan_import(
    state: State<'_, AppState>,
    sources: Vec<PathBuf>,
    destination: PathBuf,
    template: Option<String>,
) -> CvResult<ImportPlan> {
    if sources.is_empty() {
        return Err(CvError::Unexpected {
            detail: Some("plan_import sin archivos".into()),
        });
    }

    let template = template.unwrap_or_else(|| layout::DEFAULT_TEMPLATE.to_string());
    let id = state.next_id("plan");

    let plan = planner::plan(&sources, &destination, &template, id);

    /* Un plan sin entradas legibles no se guarda: no hay nada que
     * ejecutar, y guardarlo dejaría un id válido apuntando a la nada. */
    if let Some(error) = planner::empty_reason(&plan) {
        return Err(error);
    }

    state.store_plan(plan.clone());
    Ok(plan)
}

/* ─────────────────────────────────────────────────────────────────────
 * Fase 3: ejecutar.
 * ───────────────────────────────────────────────────────────────────── */

use std::collections::{HashMap, HashSet};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::import::copier::{FileOutcome, Resolution};
use crate::import::planner::ImportEntry;
use crate::import::runner::{self, ImportSink, ImportSummary};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct FileDonePayload {
    plan_id: String,
    entry_id: String,
    outcome: FileOutcome,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ImportProgressPayload {
    plan_id: String,
    done: u64,
    total: u64,
    bytes: u64,
}

/// Igual que `scan:error`: viaja el código, no la frase. Se emite una vez
/// por archivo fallido y la traducción es cosa de `strings.ts`.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ImportErrorPayload {
    plan_id: String,
    entry_id: String,
    file_name: String,
    code: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ImportFinishedPayload {
    plan_id: String,
    summary: ImportSummary,
}

struct EventSink {
    app: AppHandle,
    plan_id: String,
}

impl ImportSink for EventSink {
    fn file_done(&mut self, entry: &ImportEntry, outcome: FileOutcome) {
        let _ = self.app.emit(
            "import:file",
            FileDonePayload {
                plan_id: self.plan_id.clone(),
                entry_id: entry.id.clone(),
                outcome,
            },
        );
    }

    /* Sin estrangular, a diferencia del escaneo: aquí hay un evento por
     * archivo, no uno por cada 200, y copiar un archivo tarda órdenes de
     * magnitud más que leer su nombre. El ritmo ya lo pone el disco. */
    fn progress(&mut self, done: u64, total: u64, bytes: u64) {
        let _ = self.app.emit(
            "import:progress",
            ImportProgressPayload { plan_id: self.plan_id.clone(), done, total, bytes },
        );
    }

    fn error(&mut self, entry: &ImportEntry, error: CvError) {
        let _ = self.app.emit(
            "import:error",
            ImportErrorPayload {
                plan_id: self.plan_id.clone(),
                entry_id: entry.id.clone(),
                file_name: entry.file_name.clone(),
                code: error.code().to_string(),
            },
        );
    }
}

/// Ejecuta un plan ya calculado.
///
/// Recibe un **id**, no rutas. Lo que se copia y adónde se decidió en
/// `plan_import` y se guardó en Rust; desde aquí solo se puede elegir qué
/// hacer con cada conflicto. Si el frontend pudiera mandar destinos, un
/// bug en la página bastaría para escribir donde no se debe.
#[tauri::command]
pub fn execute_import(
    app: AppHandle,
    state: State<'_, AppState>,
    plan_id: String,
    resolutions: HashMap<String, Resolution>,
) -> CvResult<String> {
    let plan = state.get_plan(&plan_id).ok_or_else(|| CvError::Unexpected {
        detail: Some(format!("plan {plan_id} desconocido")),
    })?;

    let cancel = state.begin_import(&plan_id);

    tauri::async_runtime::spawn_blocking(move || {
        let mut sink = EventSink { app: app.clone(), plan_id: plan.id.clone() };
        let summary = runner::run(&plan, &resolutions, &cancel, &mut sink);

        let _ = app.emit(
            "import:finished",
            ImportFinishedPayload { plan_id: plan.id.clone(), summary },
        );

        tauri::Manager::state::<AppState>(&app).finish_import(&plan.id);
    });

    Ok(plan_id)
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
/// Compara byte a byte el origen contra lo que ya hay en el destino, para
/// los conflictos que el nivel 2 no pudo resolver — mismo tamaño, distinto
/// mtime, que es lo que deja una copia hecha por otro programa.
///
/// # Por qué es un comando y no parte del plan
///
/// Porque cuesta. Verificar treinta conflictos de vídeo puede ser un
/// minuto de lectura, y `plan_import` tiene que contestar en el acto para
/// que la pantalla pueda enseñar totales. Aquí lo pide quien está mirando
/// una fila concreta y ha decidido que quiere saberlo.
///
/// # No aborta por una entrada
///
/// Un archivo que desapareció entre el plan y ahora —la tarjeta se
/// retiró— sale sin veredicto y los demás siguen. Misma regla que todo lo
/// demás: un fallo por entrada nunca se lleva la operación entera.
#[tauri::command]
pub fn verify_entries(
    state: State<'_, AppState>,
    plan_id: String,
    ids: Vec<String>,
) -> CvResult<Vec<Verification>> {
    let plan = state.get_plan(&plan_id).ok_or_else(|| CvError::Unexpected {
        detail: Some(format!("plan {plan_id} desconocido")),
    })?;

    let wanted: HashSet<&str> = ids.iter().map(String::as_str).collect();

    let verdicts = plan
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
        .collect();

    Ok(verdicts)
}

/// Corta una importación en curso.
///
/// Lo ya copiado se queda: son archivos completos y verificados, y
/// borrarlos para "deshacer" sería justo la clase de operación que este
/// programa no hace.
#[tauri::command]
pub fn cancel_import(state: State<'_, AppState>, plan_id: String) -> bool {
    state.cancel_import(&plan_id)
}
