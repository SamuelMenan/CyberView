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
