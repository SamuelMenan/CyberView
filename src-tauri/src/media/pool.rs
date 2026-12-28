//! El pool acotado de miniaturas. `PLAN.md` §8, y el riesgo #8 de §12.
//!
//! # El problema que resuelve
//!
//! Hasta aquí, cada petición de `cvthumb://` se iba a su propio
//! `spawn_blocking` sin límite ninguno. Con 5.000 celdas entrando y
//! saliendo del virtualizador, eso son 5.000 decodificaciones de 12 Mpx
//! compitiendo por cuatro núcleos: la máquina se satura, cada miniatura
//! tarda más, y "ninguna operación bloquea" (`PLAN.md` §1) deja de ser
//! verdad justo cuando más se nota.
//!
//! # LIFO, y por qué importa tanto
//!
//! La cola es una **pila**, no una cola. Lo último que pidió el usuario
//! es lo que está mirando; lo primero que pidió pasó de largo hace cuatro
//! pantallas. Servir en orden de llegada es servir en orden de
//! irrelevancia — con FIFO, bajar de golpe a la mitad de la tarjeta
//! significa esperar a que se decodifiquen las 2.000 miniaturas que
//! quedaron atrás.
//!
//! # Primero lo que está a la vista
//!
//! La pila acierta con lo reciente, no con lo visible: al abrir una carpeta se
//! piden de golpe las celdas que se ven y varias filas de más, y lo último
//! pedido es la fila de más abajo. Con [`Gaze`] la cuadrícula dice qué tiene
//! delante, y eso manda. Entre lo que ella no ha nombrado gana lo más nuevo.
//!
//! # Lo que ya pasó de largo
//!
//! Se contesta sin hacerlo ([`ThumbPool::sweep`]). Rust no puede saber que un
//! `<img>` se desmontó —el navegador cancela su lado y aquí no llega nada—,
//! pero la cuadrícula sí, y lo dice con la misma lista.

use std::cmp::Reverse;
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread::available_parallelism;
use std::time::Duration;

use crate::media::gaze::{Gaze, Ranks};

/// Lo que un trabajador ejecuta. Recibe si todavía hace falta.
type Job = Box<dyn FnOnce(bool) + Send + 'static>;

/// Un encargo y de qué celda es, para saber cuánta prisa tiene.
struct Errand {
    about: Option<(PathBuf, u32)>,
    order: u64,
    job: Job,
}

/// Las dos pilas, bajo el mismo cerrojo.
#[derive(Default)]
struct Queues {
    /// Lo que cuesta un suspiro. Se atiende antes que nada.
    fast: Vec<Errand>,
    slow: Vec<Errand>,
    running: usize,
    orders: u64,
}

impl Queues {
    /// Lo que se ve, primero lo rápido; después, si `nearby`, lo de los bordes.
    fn pop(&mut self, ranks: &Ranks, nearby: bool) -> Option<Errand> {
        for near in [false, true] {
            if near && !nearby {
                return None;
            }
            for lane in [&mut self.fast, &mut self.slow] {
                let next = (0..lane.len())
                    .filter(|&at| near || lane[at].is_visible(ranks))
                    .min_by_key(|&at| (lane[at].rank(ranks), Reverse(lane[at].order)));
                if let Some(at) = next {
                    return Some(lane.swap_remove(at));
                }
            }
        }
        None
    }

    fn has_visible(&self, ranks: &Ranks) -> bool {
        self.fast.iter().chain(&self.slow).any(|errand| errand.is_visible(ranks))
    }
}

impl Errand {
    fn rank(&self, ranks: &Ranks) -> usize {
        self.about.as_ref().map_or(0, |(path, size)| ranks.of(path, *size))
    }

    fn is_visible(&self, ranks: &Ranks) -> bool {
        self.about.as_ref().is_none_or(|(path, size)| ranks.is_visible(path, *size))
    }
}

struct Shared {
    queues: Mutex<Queues>,
    ready: Condvar,
    taken: Condvar,
    gaze: Arc<Gaze>,
    /// Otro pool que va delante: mientras tenga algo a la vista que hacer, aquí
    /// solo se hace lo que se ve.
    after: Option<Arc<Shared>>,
}

/// Cada cuánto se mira si el que va delante ha acabado.
const RECHECK: Duration = Duration::from_millis(15);

impl Shared {
    fn is_busy_with_visible(&self) -> bool {
        let queues = self.lock();
        queues.running > 0 || queues.has_visible(&self.gaze.ranks())
    }

    fn lock(&self) -> MutexGuard<'_, Queues> {
        self.queues.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

pub struct ThumbPool {
    shared: Arc<Shared>,
    workers: usize,
}

impl ThumbPool {
    /// Con un número fijo de trabajadores, y mirando lo que diga `gaze`.
    pub fn new(workers: usize, gaze: Arc<Gaze>) -> Self {
        Self::start(workers, gaze, None)
    }

    /// Uno que deja para el final lo que no se ve: antes va lo visible de `ahead`.
    pub fn behind(ahead: &Self, workers: usize) -> Self {
        Self::start(workers, Arc::clone(&ahead.shared.gaze), Some(Arc::clone(&ahead.shared)))
    }

    fn start(workers: usize, gaze: Arc<Gaze>, after: Option<Arc<Shared>>) -> Self {
        let workers = workers.max(1);
        let shared = Arc::new(Shared { queues: Mutex::default(), ready: Condvar::new(), taken: Condvar::new(), gaze, after });
        for _ in 0..workers {
            let shared = Arc::clone(&shared);
            std::thread::spawn(move || work(&shared));
        }
        Self { shared, workers }
    }

    /// Encola un encargo sobre la miniatura de `path` a `size`. Vuelve en el
    /// acto. A `job` se le dice si sigue haciendo falta: **siempre se llama**,
    /// porque una petición sin contestar deja la celda esperando para siempre.
    pub fn submit(&self, path: PathBuf, size: u32, job: impl FnOnce(bool) + Send + 'static) {
        self.push(false, Some((path, size)), Box::new(job));
    }

    /// Lo mismo, por delante de lo lento.
    pub fn submit_first(&self, path: PathBuf, size: u32, job: impl FnOnce(bool) + Send + 'static) {
        self.push(true, Some((path, size)), Box::new(job));
    }

    fn push(&self, first: bool, about: Option<(PathBuf, u32)>, job: Job) {
        let mut queues = self.shared.lock();
        queues.orders += 1;
        let errand = Errand { about, order: queues.orders, job };
        if first { queues.fast.push(errand) } else { queues.slow.push(errand) }
        drop(queues);
        self.shared.ready.notify_one();
    }

    /// Contesta, sin hacerlo, lo que pidieron celdas que ya no están.
    pub fn sweep(&self) {
        let gone = {
            let mut queues = self.shared.lock();
            let ranks = self.shared.gaze.ranks();
            let is_gone = |errand: &mut Errand| {
                errand.about.as_ref().is_some_and(|(path, size)| ranks.went_by(path, *size))
            };
            let mut gone: Vec<Errand> = queues.fast.extract_if(.., is_gone).collect();
            gone.extend(queues.slow.extract_if(.., is_gone));
            gone
        };
        for errand in gone {
            (errand.job)(false);
        }
    }

    /// Espera a que lo encolado baje. Es el tope de memoria de quien trae fotos
    /// enteras más deprisa de lo que aquí se abren.
    pub fn wait_for_room(&self) {
        let mut queues = self.shared.lock();
        while queues.fast.len() + queues.slow.len() >= self.workers {
            queues = self.shared.taken.wait(queues).unwrap_or_else(PoisonError::into_inner);
        }
    }

    pub fn workers(&self) -> usize {
        self.workers
    }

    /// Cuántos encargos esperan, de los dos carriles.
    pub fn pending(&self) -> usize {
        let queues = self.shared.lock();
        queues.fast.len() + queues.slow.len()
    }

    pub fn is_idle(&self) -> bool {
        let queues = self.shared.lock();
        queues.fast.is_empty() && queues.slow.is_empty() && queues.running == 0
    }
}

/// El bucle de un trabajador. No termina: vive lo que vive el proceso.
fn work(shared: &Shared) {
    let mut queues = shared.lock();
    loop {
        /* Antes de abrir la lista de lo visible: el otro también la abre. */
        let nearby = shared.after.as_ref().is_none_or(|ahead| !ahead.is_busy_with_visible());
        let next = queues.pop(&shared.gaze.ranks(), nearby);
        let Some(errand) = next else {
            queues = if queues.fast.is_empty() && queues.slow.is_empty() {
                shared.ready.wait(queues).unwrap_or_else(PoisonError::into_inner)
            } else {
                shared.ready.wait_timeout(queues, RECHECK).unwrap_or_else(PoisonError::into_inner).0
            };
            continue;
        };
        queues.running += 1;
        drop(queues);
        shared.taken.notify_all();

        /* El pánico de un trabajo no se lleva por delante al trabajador.
         *
         * Sin esto, un archivo que hiciera entrar en pánico al decodificador
         * dejaría el pool con un hilo menos **para siempre**. Los cuatro
         * archivos malos de una tarjeta vieja bastarían para quedarse sin pool.
         *
         * Depende de `panic = "unwind"` en el perfil release de `Cargo.toml`. */
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| (errand.job)(true)));

        queues = shared.lock();
        queues.running -= 1;
    }
}

/// Cuántos trabajadores levantar.
///
/// # Por qué la mitad y no uno menos que todos
///
/// Aquí ponía `available_parallelism() - 1`, con la idea de "dejar un
/// núcleo libre". Pero ese método devuelve los procesadores **lógicos**,
/// así que en la máquina donde se midió —6 físicos, 12 lógicos— dejaba
/// once hilos decodificando y cero margen de verdad: el proceso que pinta
/// la ventana es otro y se quedaba sin turno. De ahí los tirones al
/// desplazarse mientras la galería se llenaba.
///
/// # La medida
///
/// Generando 60 fotos de 16 Mpx de una tarjeta real, con la caché del
/// sistema caliente:
///
/// | Trabajadores | Fotos/s | 356 fotos |
/// |---|---|---|
/// | 1  | 16,3  | 21,8 s |
/// | 2  | 32,6  | 10,9 s |
/// | 4  | 61,4  |  5,8 s |
/// | 6  | 80,4  |  4,4 s |
/// | 8  | 94,6  |  3,8 s |
/// | 11 | 104,8 |  3,4 s |
///
/// **No hay rodilla**: el rendimiento sube casi lineal hasta el final. O
/// sea que el número no se elige por rendimiento — se elige por cuánto
/// dejar libre, y lo que cuesta dejarlo es **un segundo** sobre la tarjeta
/// entera.
///
/// Un segundo de más en las miniaturas definitivas no se percibe, sobre
/// todo desde que la vista previa del EXIF llena la cuadrícula en 253 ms.
/// Un desplazamiento a tirones se percibe siempre.
///
/// La mitad de los lógicos son los físicos en una máquina con SMT, que es
/// la mayoría. En una sin SMT queda conservador a propósito: preferir que
/// sobre máquina antes que ahogar la que hay.
pub fn default_workers() -> usize {
    available_parallelism().map(|n| n.get() / 2).unwrap_or(1).max(1)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::mpsc;

    /// Cuánto se espera como mucho a que el pool haga algo. Generoso:
    /// una máquina de CI cargada puede tardar, y un test que parpadea es
    /// peor que no tenerlo.
    const PATIENCE: Duration = Duration::from_secs(5);

    fn pool_of(workers: usize) -> ThumbPool {
        ThumbPool::new(workers, Arc::default())
    }

    /// Un pool de uno, parado hasta que se suelte lo devuelto.
    fn stopped(gaze: &Arc<Gaze>) -> (ThumbPool, mpsc::Sender<()>) {
        let pool = ThumbPool::new(1, Arc::clone(gaze));
        let (open, closed) = mpsc::channel::<()>();
        let (started, ready) = mpsc::channel();
        pool.submit("puerta".into(), 1, move |_| {
            started.send(()).unwrap();
            let _ = closed.recv();
        });
        ready.recv_timeout(PATIENCE).expect("el trabajador no arrancó");
        (pool, open)
    }

    #[test]
    fn what_is_on_screen_goes_first_and_from_the_top() {
        let gaze = Arc::new(Gaze::default());
        let (pool, door) = stopped(&gaze);
        let (tx, rx) = mpsc::channel();
        for name in ["1", "2", "3", "abajo"] {
            let tx = tx.clone();
            pool.submit(name.into(), 9, move |_| tx.send(name).unwrap());
        }
        gaze.look(["1", "2", "3"].map(PathBuf::from).to_vec(), 3, 9);
        gaze.look(["2", "3", "1"].map(PathBuf::from).to_vec(), 3, 9);
        drop((door, tx));
        assert_eq!(rx.iter().collect::<Vec<_>>(), ["abajo", "2", "3", "1"], "lo que nadie nombra es de otra pantalla");
    }

    #[test]
    fn the_rows_off_screen_wait_for_the_visible_ones_of_the_other_pool() {
        let gaze = Arc::new(Gaze::default());
        let (heavy, door) = stopped(&gaze);
        let light = ThumbPool::behind(&heavy, 1);
        gaze.look(["vista", "borde"].map(PathBuf::from).to_vec(), 1, 9);
        let (tx, rx) = mpsc::channel();
        for name in ["borde", "vista"] {
            let tx = tx.clone();
            light.submit(name.into(), 9, move |_| tx.send(name).unwrap());
        }
        assert_eq!(rx.recv_timeout(PATIENCE), Ok("vista"));
        assert!(rx.recv_timeout(Duration::from_millis(80)).is_err());
        drop(door);
        assert_eq!(rx.recv_timeout(PATIENCE), Ok("borde"));
    }

    /// Al abrir una foto, su copia no espera a la miniatura que quedó a medias.
    #[test]
    fn the_viewer_never_waits_for_the_gallery() {
        let gaze = Arc::new(Gaze::default());
        let (heavy, _door) = stopped(&gaze);
        let light = ThumbPool::behind(&heavy, 1);
        gaze.look(["otra", "foto"].map(PathBuf::from).to_vec(), 1, 9);
        let (tx, rx) = mpsc::channel();
        let ask = |size| {
            let tx = tx.clone();
            light.submit("foto".into(), size, move |_| tx.send(size).unwrap());
        };
        ask(2048);
        assert_eq!(rx.recv_timeout(PATIENCE), Ok(2048), "con la cuadrícula aún puesta");
        gaze.look(Vec::new(), 0, 9);
        ask(9);
        assert_eq!(rx.recv_timeout(PATIENCE), Ok(9), "y ya cerrada");
    }

    #[test]
    fn what_went_by_is_answered_without_doing_it() {
        let gaze = Arc::new(Gaze::default());
        let (pool, _door) = stopped(&gaze);
        let (tx, rx) = mpsc::channel();
        for (name, size) in [("pasada", 9), ("pasada", 500), ("nueva", 9)] {
            let tx = tx.clone();
            pool.submit(name.into(), size, move |needed| tx.send((name, size, needed)).unwrap());
        }
        gaze.look(vec!["pasada".into()], 1, 9);
        gaze.look(vec!["nueva".into()], 1, 9);
        pool.sweep();
        assert_eq!(rx.try_iter().collect::<Vec<_>>(), [("pasada", 9, false)], "la de 500 es de la ficha");
        assert_eq!(pool.pending(), 2);
        gaze.look(Vec::new(), 0, 9);
        pool.sweep();
        assert_eq!(pool.pending(), 2, "sin cuadrícula no se barre nada");
    }

    #[test]
    fn every_submitted_job_runs() {
        let pool = pool_of(3);
        let (tx, rx) = mpsc::channel();

        for i in 0..20 {
            let tx = tx.clone();
            pool.submit("a".into(), 1, move |_| tx.send(i).unwrap());
        }
        drop(tx);

        let mut seen: Vec<i32> = rx.iter().collect();
        seen.sort_unstable();

        assert_eq!(seen, (0..20).collect::<Vec<i32>>());
    }

    /// Lo que de verdad hay que garantizar: que nunca haya más
    /// decodificaciones a la vez que trabajadores. Es la razón de ser del
    /// módulo entero.
    #[test]
    fn never_runs_more_jobs_at_once_than_it_has_workers() {
        let pool = pool_of(2);

        let live = Arc::new(AtomicUsize::new(0));
        let peak = Arc::new(AtomicUsize::new(0));
        let (tx, rx) = mpsc::channel();

        for _ in 0..30 {
            let (live, peak, tx) = (Arc::clone(&live), Arc::clone(&peak), tx.clone());
            pool.submit("a".into(), 1, move |_| {
                let now = live.fetch_add(1, Ordering::SeqCst) + 1;
                peak.fetch_max(now, Ordering::SeqCst);

                // Un trabajo instantáneo casi nunca se solapa con otro, y
                // el test pasaría sin probar nada.
                std::thread::sleep(Duration::from_millis(5));

                live.fetch_sub(1, Ordering::SeqCst);
                tx.send(()).unwrap();
            });
        }
        drop(tx);

        for _ in 0..30 {
            rx.recv_timeout(PATIENCE).expect("el pool se quedó parado");
        }

        assert!(
            peak.load(Ordering::SeqCst) <= 2,
            "llegó a {} a la vez con 2 trabajadores",
            peak.load(Ordering::SeqCst)
        );
    }

    /// Lo último pedido es lo primero servido.
    ///
    /// Con un solo trabajador y bloqueándolo mientras se encola, el orden
    /// es determinista: sin el bloqueo, el primer trabajo saldría antes
    /// de que el segundo entre y no se estaría midiendo nada.
    #[test]
    fn the_newest_request_is_served_first() {
        let pool = pool_of(1);

        let (gate_tx, gate_rx) = mpsc::channel::<()>();
        let (started_tx, started_rx) = mpsc::channel::<()>();
        let (order_tx, order_rx) = mpsc::channel::<u8>();

        // Ocupa al único trabajador hasta que se le abra la puerta.
        pool.submit("a".into(), 1, move |_| {
            started_tx.send(()).unwrap();
            gate_rx.recv().unwrap();
        });
        started_rx.recv_timeout(PATIENCE).expect("el trabajador no arrancó");

        for i in 1..=3u8 {
            let order_tx = order_tx.clone();
            pool.submit("a".into(), 1, move |_| order_tx.send(i).unwrap());
        }
        drop(order_tx);

        gate_tx.send(()).unwrap();

        let served: Vec<u8> = order_rx.iter().collect();
        assert_eq!(served, vec![3, 2, 1], "se sirvió en orden de llegada, no al revés");
    }

    /// El carril rápido adelanta a lo que ya estaba encolado.
    ///
    /// Es la razón de ser de la segunda pila: la cuadrícula pide la vista
    /// previa y la miniatura a la vez, y una vista previa que espera
    /// detrás de once decodificaciones llegaría DESPUÉS que la miniatura
    /// que venía a tapar. Entonces no taparía nada.
    #[test]
    fn the_fast_lane_goes_before_what_was_already_queued() {
        let pool = pool_of(1);

        let (gate_tx, gate_rx) = mpsc::channel::<()>();
        let (started_tx, started_rx) = mpsc::channel::<()>();
        let (order_tx, order_rx) = mpsc::channel::<&'static str>();

        // Ocupa al único trabajador hasta que se le abra la puerta.
        pool.submit("a".into(), 1, move |_| {
            started_tx.send(()).unwrap();
            gate_rx.recv().unwrap();
        });
        started_rx.recv_timeout(PATIENCE).expect("el trabajador no arrancó");

        // Tres lentos encolados ANTES que el rápido.
        for _ in 0..3 {
            let tx = order_tx.clone();
            pool.submit("a".into(), 1, move |_| tx.send("lento").unwrap());
        }

        let tx = order_tx.clone();
        pool.submit_first("a".into(), 1, move |_| tx.send("rapido").unwrap());
        drop(order_tx);

        gate_tx.send(()).unwrap();

        let served: Vec<&str> = order_rx.iter().collect();
        assert_eq!(served.first(), Some(&"rapido"), "se sirvió {served:?}");
        assert_eq!(served.len(), 4, "se perdió alguno: {served:?}");
    }

    /// Y el carril rápido no deja sin turno al lento: lo de abajo se
    /// acaba sirviendo igual.
    #[test]
    fn the_slow_lane_is_not_starved() {
        let pool = pool_of(2);
        let (tx, rx) = mpsc::channel();

        for _ in 0..10 {
            let tx = tx.clone();
            pool.submit("a".into(), 1, move |_| tx.send(()).unwrap());
        }
        for _ in 0..10 {
            let tx = tx.clone();
            pool.submit_first("a".into(), 1, move |_| tx.send(()).unwrap());
        }
        drop(tx);

        for _ in 0..20 {
            rx.recv_timeout(PATIENCE).expect("alguien se quedó sin servir");
        }
    }

    #[test]
    fn a_job_that_panics_does_not_cost_a_worker() {
        let pool = pool_of(1);

        pool.submit("a".into(), 1, |_| panic!("un archivo imposible"));

        let (tx, rx) = mpsc::channel();
        pool.submit("a".into(), 1, move |_| tx.send("vivo").unwrap());

        assert_eq!(
            rx.recv_timeout(PATIENCE).ok(),
            Some("vivo"),
            "el pánico se llevó al trabajador por delante"
        );
    }

    #[test]
    fn there_is_always_at_least_one_worker() {
        assert_eq!(pool_of(0).workers(), 1);
        assert!(default_workers() >= 1);
    }

    /// La mitad de la máquina, para que la otra mitad pinte la ventana.
    #[test]
    fn it_leaves_half_the_machine_to_everything_else() {
        let logical = available_parallelism().map(|n| n.get()).unwrap_or(1);

        assert_eq!(default_workers(), (logical / 2).max(1));
        assert!(default_workers() <= logical, "más trabajadores que procesadores");
    }
}
