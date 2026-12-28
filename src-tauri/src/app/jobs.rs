//! Los trabajos largos en curso y cómo pararlos.
//!
//! Escanear, importar y convertir vídeo son lo mismo desde aquí: algo con
//! un identificador que se puede cancelar y que se quita solo al acabar.
//!
//! La bandera es un `Arc<AtomicBool>` y no un canal porque se consulta
//! dentro de bucles cerrados: leer un atómico cuesta lo que una
//! comparación, y recibir de un canal no.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

type Live = Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>;

#[derive(Default)]
pub struct JobRegistry {
    live: Live,
}

/// Un trabajo en marcha. **Al soltarlo desaparece del registro**, también
/// si el hilo entra en pánico: por eso no hay ningún `finish` que olvidar.
pub struct Job {
    id: String,
    cancel: Arc<AtomicBool>,
    live: Live,
}

impl JobRegistry {
    /// `None` si ese identificador ya está en marcha.
    pub fn begin(&self, id: &str) -> Option<Job> {
        let mut live = self.live.lock().unwrap_or_else(PoisonError::into_inner);
        if live.contains_key(id) {
            return None;
        }

        let cancel = Arc::new(AtomicBool::new(false));
        live.insert(id.to_string(), Arc::clone(&cancel));
        Some(Job { id: id.to_string(), cancel, live: Arc::clone(&self.live) })
    }

    /// `false` si ya no existe, que **no** es un error: se pidió que parase
    /// y está parado.
    pub fn cancel(&self, id: &str) -> bool {
        match self.live.lock().unwrap_or_else(PoisonError::into_inner).get(id) {
            Some(flag) => {
                flag.store(true, Ordering::Relaxed);
                true
            }
            None => false,
        }
    }
}

impl JobRegistry {
    pub fn busy(&self) -> bool {
        !self.live.lock().unwrap_or_else(PoisonError::into_inner).is_empty()
    }

    pub fn cancel_all(&self) {
        for flag in self.live.lock().unwrap_or_else(PoisonError::into_inner).values() {
            flag.store(true, Ordering::Relaxed);
        }
    }
}

impl Job {
    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn cancel_flag(&self) -> &AtomicBool {
        &self.cancel
    }
}

impl Drop for Job {
    fn drop(&mut self) {
        self.live.lock().unwrap_or_else(PoisonError::into_inner).remove(&self.id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cancelling_one_job_leaves_the_others_running() {
        let jobs = JobRegistry::default();
        let (a, b) = (jobs.begin("a").unwrap(), jobs.begin("b").unwrap());

        assert!(jobs.cancel("a"));
        assert!(jobs.cancel("a"), "dos veces es inofensivo");
        assert!(a.cancel_flag().load(Ordering::Relaxed));
        assert!(!b.cancel_flag().load(Ordering::Relaxed));
    }

    #[test]
    fn all_of_them_can_be_stopped_at_once() {
        let jobs = JobRegistry::default();
        assert!(!jobs.busy());
        let (a, b) = (jobs.begin("a").unwrap(), jobs.begin("b").unwrap());
        jobs.cancel_all();
        assert!(a.cancel_flag().load(Ordering::Relaxed) && b.cancel_flag().load(Ordering::Relaxed));
        assert!(jobs.busy(), "parar no es haber parado");
        drop((a, b));
        assert!(!jobs.busy());
    }

    #[test]
    fn a_dropped_job_is_gone() {
        let jobs = JobRegistry::default();
        drop(jobs.begin("a").unwrap());

        assert!(!jobs.cancel("a"));
        assert!(jobs.begin("a").is_some());
    }

    #[test]
    fn the_same_job_cannot_run_twice_at_once() {
        let jobs = JobRegistry::default();
        let _running = jobs.begin("plan-1").unwrap();
        assert!(jobs.begin("plan-1").is_none());
    }

    #[test]
    fn a_job_that_panics_is_removed_too() {
        let jobs = JobRegistry::default();
        let job = jobs.begin("a").unwrap();
        let _ = std::thread::spawn(move || {
            let _job = job;
            panic!("a propósito");
        })
        .join();
        assert!(!jobs.cancel("a"));
    }
}
