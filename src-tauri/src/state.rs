//! Lo que la aplicación recuerda entre comandos.
//!
//! Por ahora solo los escaneos vivos y su bandera de cancelación. La
//! caché y las colas de miniaturas vendrán aquí cuando existan
//! (`PLAN.md` §3).
//!
//! La bandera es un `Arc<AtomicBool>` y no un canal porque el walker la
//! consulta cada 64 entradas dentro de un bucle cerrado: leer un atómico
//! cuesta lo que una comparación, y recibir de un canal no.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use crate::import::planner::ImportPlan;
use crate::media::pool::ThumbPool;

/// Identificador de un escaneo. Es opaco para el frontend: solo lo
/// devuelve `scan_folder` y lo vuelve a pasar a `cancel_scan`.
pub type ScanId = String;

#[derive(Default)]
pub struct AppState {
    /// Los escaneos en curso. Se quita la entrada al terminar, así que el
    /// mapa mide cuántos hay vivos, no cuántos hubo.
    scans: Mutex<HashMap<ScanId, Arc<AtomicBool>>>,
    next_id: AtomicU64,

    /* Los planes de importación calculados y todavía sin ejecutar.
     *
     * Se guardan en Rust y no en el frontend a propósito: `execute_import`
     * recibe un id y unas resoluciones, no una lista de rutas. Si el
     * frontend pudiera mandar las rutas de destino, una página comprometida
     * —o un bug— podría pedir que se escriba donde quisiera. Así lo único
     * que puede elegir es qué hacer con lo que YA se calculó y validó. */
    plans: Mutex<HashMap<String, ImportPlan>>,

    /// Importaciones en curso y su bandera de cancelación.
    imports: Mutex<HashMap<String, Arc<AtomicBool>>>,

    /* Las conversiones a copia reproducible en curso.
     *
     * Mismo trato que las importaciones y por el mismo motivo: son largas
     * y hay que poder pararlas. Aquí la cancelación es además lo normal —
     * salir del visor antes de que termine es un gesto de un segundo. */
    playables: Mutex<HashMap<String, Arc<AtomicBool>>>,

    /* El pool que decodifica las miniaturas.
     *
     * La cabecera de este archivo llevaba desde el principio que "las
     * colas de miniaturas vendrán aquí cuando existan". Ya existen.
     *
     * En un `OnceLock`, y no construido de entrada, porque crear el pool
     * levanta hilos: `AppState::default()` lo llaman también las pruebas
     * de este módulo, que no piden una sola miniatura. Así los hilos
     * aparecen con la primera petición de verdad. */
    thumbs: OnceLock<ThumbPool>,
}

impl AppState {
    /// El pool de miniaturas, creado la primera vez que se pide.
    pub fn thumb_pool(&self) -> &ThumbPool {
        self.thumbs.get_or_init(ThumbPool::new)
    }

    /// Registra un escaneo nuevo y devuelve su id y su bandera.
    ///
    /// El id es un contador y no un hash de la ruta: escanear dos veces
    /// la misma carpeta son dos escaneos distintos, y si compartieran id
    /// cancelar el segundo mataría al primero.
    pub fn begin_scan(&self) -> (ScanId, Arc<AtomicBool>) {
        let id = self.next_id("scan");
        let cancel = Arc::new(AtomicBool::new(false));
        self.scans.lock().unwrap().insert(id.clone(), Arc::clone(&cancel));
        (id, cancel)
    }

    /// Marca un escaneo para que pare. Devuelve `false` si ya no existe
    /// —terminó solo, o se canceló dos veces—, que **no** es un error:
    /// el usuario pidió que parase y está parado.
    pub fn cancel_scan(&self, id: &str) -> bool {
        match self.scans.lock().unwrap().get(id) {
            Some(flag) => {
                flag.store(true, Ordering::Relaxed);
                true
            }
            None => false,
        }
    }

    /// Lo llama el escaneo al terminar, haya acabado o lo hayan cortado.
    pub fn finish_scan(&self, id: &str) {
        self.scans.lock().unwrap().remove(id);
    }

    #[cfg(test)]
    fn live_scans(&self) -> usize {
        self.scans.lock().unwrap().len()
    }

    /// Guarda un plan recién calculado y devuelve su id.
    pub fn store_plan(&self, plan: ImportPlan) -> String {
        let id = plan.id.clone();
        self.plans.lock().unwrap().insert(id.clone(), plan);
        id
    }

    /// Una copia del plan, para ejecutarlo.
    ///
    /// Devuelve `None` si el id no existe: un plan inventado no debe
    /// escribir nada. **No lo quita del registro** —de ahí que no se
    /// llame `take`— porque reintentar una importación fallida tiene que
    /// poder usar el mismo plan.
    pub fn get_plan(&self, id: &str) -> Option<ImportPlan> {
        self.plans.lock().unwrap().get(id).cloned()
    }

    /// Registra una importación en curso y devuelve su bandera.
    pub fn begin_import(&self, plan_id: &str) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        self.imports.lock().unwrap().insert(plan_id.to_string(), Arc::clone(&flag));
        flag
    }

    /// Marca una importación para que pare. `false` si ya no estaba viva,
    /// que no es un error: el usuario pidió que parase y está parada.
    pub fn cancel_import(&self, plan_id: &str) -> bool {
        match self.imports.lock().unwrap().get(plan_id) {
            Some(flag) => {
                flag.store(true, Ordering::Relaxed);
                true
            }
            None => false,
        }
    }

    pub fn finish_import(&self, plan_id: &str) {
        self.imports.lock().unwrap().remove(plan_id);
    }

    /// Registra una conversión en curso y devuelve su bandera.
    pub fn begin_playable(&self, job_id: &str) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        self.playables.lock().unwrap().insert(job_id.to_string(), Arc::clone(&flag));
        flag
    }

    /// Marca una conversión para que pare. `false` si ya no estaba viva,
    /// que no es un error: se pidió que parase y está parada.
    pub fn cancel_playable(&self, job_id: &str) -> bool {
        match self.playables.lock().unwrap().get(job_id) {
            Some(flag) => {
                flag.store(true, Ordering::Relaxed);
                true
            }
            None => false,
        }
    }

    pub fn finish_playable(&self, job_id: &str) {
        self.playables.lock().unwrap().remove(job_id);
    }

    /// El siguiente identificador con el prefijo dado. Los escaneos y los
    /// planes comparten contador, así que un id nunca sirve para los dos.
    pub fn next_id(&self, prefix: &str) -> String {
        format!("{prefix}-{}", self.next_id.fetch_add(1, Ordering::Relaxed))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_scan_gets_its_own_id_and_flag() {
        let state = AppState::default();
        let (first, flag_a) = state.begin_scan();
        let (second, flag_b) = state.begin_scan();

        assert_ne!(first, second);
        assert_eq!(state.live_scans(), 2);

        state.cancel_scan(&first);
        assert!(flag_a.load(Ordering::Relaxed));
        assert!(!flag_b.load(Ordering::Relaxed), "cancelar uno no toca al otro");
    }

    /// El caso que justifica que el id sea un contador: la misma carpeta
    /// escaneada dos veces son dos escaneos.
    #[test]
    fn scanning_the_same_folder_twice_gives_two_scans() {
        let state = AppState::default();
        let (first, flag_a) = state.begin_scan();
        let (_second, flag_b) = state.begin_scan();

        state.cancel_scan(&first);

        assert!(flag_a.load(Ordering::Relaxed));
        assert!(!flag_b.load(Ordering::Relaxed));
    }

    #[test]
    fn finishing_removes_it_from_the_registry() {
        let state = AppState::default();
        let (id, _flag) = state.begin_scan();
        assert_eq!(state.live_scans(), 1);

        state.finish_scan(&id);
        assert_eq!(state.live_scans(), 0);
    }

    /// Cancelar algo que ya terminó no es un error: el usuario pidió que
    /// parase y está parado.
    #[test]
    fn cancelling_an_unknown_scan_is_not_an_error() {
        let state = AppState::default();
        assert!(!state.cancel_scan("scan-404"));

        let (id, _flag) = state.begin_scan();
        state.finish_scan(&id);
        assert!(!state.cancel_scan(&id));
    }

    fn a_plan(id: &str) -> ImportPlan {
        ImportPlan {
            id: id.to_string(),
            destination_root: std::path::PathBuf::from(r"C:\out"),
            entries: Vec::new(),
            totals: Default::default(),
        }
    }

    #[test]
    fn a_stored_plan_comes_back_by_its_id() {
        let state = AppState::default();
        let id = state.store_plan(a_plan("plan-7"));

        assert_eq!(id, "plan-7");
        assert_eq!(state.get_plan("plan-7").unwrap().id, "plan-7");
    }

    /// Un id inventado no puede acabar escribiendo nada.
    #[test]
    fn an_unknown_plan_is_none() {
        let state = AppState::default();
        assert!(state.get_plan("plan-inventado").is_none());
    }

    /// Consultarlo no lo consume: reintentar una importación fallida
    /// tiene que poder usar el mismo plan.
    #[test]
    fn reading_a_plan_does_not_consume_it() {
        let state = AppState::default();
        state.store_plan(a_plan("plan-1"));

        assert!(state.get_plan("plan-1").is_some());
        assert!(state.get_plan("plan-1").is_some());
    }

    /// Escaneos y planes comparten contador, así que un id de escaneo
    /// nunca vale como id de plan ni al revés.
    #[test]
    fn ids_never_collide_across_kinds() {
        let state = AppState::default();
        let (scan, _flag) = state.begin_scan();
        let plan = state.next_id("plan");

        assert_ne!(scan, plan);
        assert!(scan.starts_with("scan-"));
        assert!(plan.starts_with("plan-"));
    }

    #[test]
    fn cancelling_twice_is_harmless() {
        let state = AppState::default();
        let (id, flag) = state.begin_scan();

        assert!(state.cancel_scan(&id));
        assert!(state.cancel_scan(&id));
        assert!(flag.load(Ordering::Relaxed));
    }
}
