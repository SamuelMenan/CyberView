//! Importar. La lógica está en `app::import`.

use std::collections::HashMap;
use std::path::PathBuf;

use tauri::{AppHandle, Manager, State};

use crate::app::{self, import::Verification};
use crate::error::{CvError, CvResult};
use crate::import::copier::Resolution;
use crate::import::planner::ImportPlan;
use crate::state::AppState;

/// `Pictures/CyberView`, la sugerencia de `PLAN.md` §10. Solo se propone.
///
/// Si el sistema no da la carpeta de imágenes se devuelve un error en vez
/// de inventar una ruta que el usuario no reconocería.
#[tauri::command]
pub fn default_destination(app: AppHandle) -> CvResult<PathBuf> {
    app.path().picture_dir().map(|dir| dir.join("CyberView")).map_err(|_| CvError::Unexpected {
        detail: Some("no hay carpeta de imágenes en este sistema".into()),
    })
}

#[tauri::command]
pub async fn plan_import(
    app: AppHandle,
    request_id: String,
    sources: Vec<PathBuf>,
    destination: PathBuf,
    template: Option<String>,
) -> CvResult<ImportPlan> {
    app::blocking(move || {
        app::import::plan(&app, &request_id, &sources, &destination, template.as_deref())
    })
    .await
}

/// Deja de preparar un plan. `false` si ya había terminado.
#[tauri::command]
pub fn cancel_plan(state: State<'_, AppState>, request_id: String) -> bool {
    state.plannings.cancel(&request_id)
}

#[tauri::command]
pub async fn execute_import(
    app: AppHandle,
    plan_id: String,
    resolutions: HashMap<String, Resolution>,
    verify: bool,
) -> CvResult<String> {
    app::blocking(move || {
        app::import::start(app, &plan_id, resolutions, verify)?;
        Ok(plan_id)
    })
    .await
}

#[tauri::command]
pub async fn verify_entries(
    app: AppHandle,
    plan_id: String,
    ids: Vec<String>,
) -> CvResult<Vec<Verification>> {
    app::blocking(move || app::import::verify(&app.state::<AppState>(), &plan_id, &ids)).await
}

/// Lo ya copiado se queda: son archivos completos y verificados.
#[tauri::command]
pub fn cancel_import(state: State<'_, AppState>, plan_id: String) -> bool {
    state.imports.cancel(&plan_id)
}
