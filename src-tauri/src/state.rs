//! Lo que la aplicación recuerda entre comandos.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock, PoisonError};

use crate::app::ahead::Ahead;
use crate::app::closing::Closing;
use crate::app::jobs::JobRegistry;
use crate::app::library;
use crate::error::CvResult;
use crate::import::planner::ImportPlan;
use crate::library::marks::Marks;
use crate::media::desk::Desk;

#[derive(Default)]
pub struct AppState {
    pub scans: JobRegistry,
    pub plannings: JobRegistry,
    pub imports: JobRegistry,
    pub playables: JobRegistry,
    pub plans: PlanStore,
    pub closing: Closing,
    pub ahead: Ahead,
    /// De quién es el turno de leer los datos de los archivos.
    pub describing: Mutex<()>,
    marks: OnceLock<Marks>,
    next_id: AtomicU64,

    /* En un `OnceLock` porque crearla levanta hilos, y las pruebas de este
     * módulo no piden una sola miniatura. */
    desk: OnceLock<Arc<Desk>>,
}

impl AppState {
    /// Quien hace las miniaturas, desde la primera vez que se pide una.
    pub fn desk(&self) -> &Arc<Desk> {
        self.desk.get_or_init(Desk::new)
    }

    /// Las estrellas y el historial, abiertos la primera vez que hacen falta.
    pub fn marks(&self, app: &tauri::AppHandle) -> CvResult<&Marks> {
        if let Some(marks) = self.marks.get() {
            return Ok(marks);
        }
        let opened = Marks::open(&library::folder(app)?)?;
        Ok(self.marks.get_or_init(|| opened))
    }

    /// Un contador, no un hash de la ruta: escanear dos veces la misma
    /// carpeta son dos escaneos. El contador es uno solo, así que un id
    /// nunca sirve para dos cosas.
    pub fn next_id(&self, prefix: &str) -> String {
        format!("{prefix}-{}", self.next_id.fetch_add(1, Ordering::Relaxed))
    }
}

/// Cuántos planes se recuerdan.
///
/// La pantalla solo usa el último, pero al cambiar deprisa de destino dos
/// pueden calcularse a la vez y terminar en cualquier orden. Con uno solo,
/// el que llega tarde borraría al bueno.
const MAX_PLANS: usize = 4;

/// Los planes calculados y pendientes de ejecutar.
#[derive(Default)]
pub struct PlanStore {
    plans: Mutex<VecDeque<ImportPlan>>,
}

impl PlanStore {
    pub fn store(&self, plan: ImportPlan) {
        let mut plans = self.lock();
        plans.push_back(plan);
        if plans.len() > MAX_PLANS {
            plans.pop_front();
        }
    }

    /// Una copia. `None` si el id no existe: un plan inventado no puede
    /// escribir nada.
    pub fn get(&self, id: &str) -> Option<ImportPlan> {
        self.lock().iter().find(|plan| plan.id == id).cloned()
    }

    pub fn forget(&self, id: &str) {
        self.lock().retain(|plan| plan.id != id);
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, VecDeque<ImportPlan>> {
        self.plans.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn a_plan(id: &str) -> ImportPlan {
        ImportPlan {
            id: id.to_string(),
            destination_root: std::path::PathBuf::from(r"C:\out"),
            free_bytes: None,
            entries: Vec::new(),
            totals: Default::default(),
        }
    }

    #[test]
    fn a_stored_plan_can_be_read_until_it_is_forgotten() {
        let plans = PlanStore::default();
        plans.store(a_plan("plan-1"));

        assert!(plans.get("plan-1").is_some());
        assert!(plans.get("plan-1").is_some(), "leerlo no lo gasta");
        assert!(plans.get("plan-inventado").is_none());

        plans.forget("plan-1");
        assert!(plans.get("plan-1").is_none());
    }

    /// M1 de la auditoría: cada cambio de destino dejaba otro plan.
    #[test]
    fn old_plans_do_not_pile_up() {
        let plans = PlanStore::default();
        for n in 0..50 {
            plans.store(a_plan(&format!("plan-{n}")));
        }

        assert_eq!(plans.lock().len(), MAX_PLANS);
        assert!(plans.get("plan-49").is_some());
    }

    #[test]
    fn ids_never_repeat_across_kinds() {
        let state = AppState::default();
        assert_eq!(state.next_id("scan"), "scan-0");
        assert_eq!(state.next_id("plan"), "plan-1");
    }
}
