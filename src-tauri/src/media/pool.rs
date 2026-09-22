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
//! # Lo que NO se hace: descartar
//!
//! `PLAN.md` §8 pedía además un token de generación: que la petición
//! *muriera* si el `<img>` se desmontó. No se construye, y conviene que
//! el motivo quede escrito porque parece un olvido.
//!
//! Rust no puede saberlo. `UriSchemeResponder` es un callback sin señal
//! de desconexión: el navegador cancela su lado de la petición y a este
//! lado no llega nada. Y descartar a ciegas es peor que no descartar,
//! porque un trabajo que se tira sin contestar deja el `<img>` colgado
//! para siempre, y contestarle 404 deja una celda rota que ya no se
//! reintenta. Una miniatura que tarda es un defecto; una que no llega
//! nunca es un fallo.
//!
//! Lo que sí resuelve el problema de verdad es el LIFO: una petición
//! vieja no se descarta, simplemente pierde contra todas las nuevas.
//! Acaba sirviéndose cuando la pila se vacía, que es exactamente cuando
//! ya no estorba a nadie.

use std::sync::{Arc, Condvar, Mutex};
use std::thread::available_parallelism;

/// Lo que un trabajador ejecuta. Cerrado sobre lo que haga falta.
type Job = Box<dyn FnOnce() + Send + 'static>;

/// Las dos pilas, bajo el mismo cerrojo.
#[derive(Default)]
struct Queues {
    /// Vistas previas del EXIF: ~1 ms. Se atienden antes que nada.
    fast: Vec<Job>,
    /// Miniaturas de verdad: ~64 ms.
    slow: Vec<Job>,
}

impl Queues {
    fn pop(&mut self) -> Option<Job> {
        self.fast.pop().or_else(|| self.slow.pop())
    }
}

struct Shared {
    /// Las pilas. Se sacan por el final, que es lo que las hace LIFO.
    stack: Mutex<Queues>,
    ready: Condvar,
}

pub struct ThumbPool {
    shared: Arc<Shared>,
    workers: usize,
}

impl ThumbPool {
    /// Con la mitad de los procesadores lógicos. Ver [`default_workers`].
    pub fn new() -> Self {
        Self::with_workers(default_workers())
    }

    /// Con un número fijo. Existe para las pruebas, que necesitan saber
    /// cuántos hay para poder afirmar algo sobre el orden.
    pub fn with_workers(workers: usize) -> Self {
        let workers = workers.max(1);
        let shared = Arc::new(Shared {
            stack: Mutex::new(Queues::default()),
            ready: Condvar::new(),
        });

        for _ in 0..workers {
            let shared = Arc::clone(&shared);
            std::thread::spawn(move || work(&shared));
        }

        Self { shared, workers }
    }

    /// Encola un trabajo. Vuelve en el acto.
    pub fn submit(&self, job: impl FnOnce() + Send + 'static) {
        self.shared.stack.lock().unwrap().slow.push(Box::new(job));
        self.shared.ready.notify_one();
    }

    /// Encola un trabajo **por delante de los demás**.
    ///
    /// Para la vista previa del EXIF, que cuesta ~1 ms contra los ~64 de
    /// una miniatura completa. Sin este carril no serviría de nada: la
    /// cuadrícula pide las dos cosas a la vez, y una vista previa que
    /// espera detrás de once decodificaciones llega después que la
    /// miniatura que venía a tapar.
    ///
    /// No hay riesgo de dejar sin turno a lo lento: las vistas previas se
    /// piden una vez por celda y se acaban.
    pub fn submit_first(&self, job: impl FnOnce() + Send + 'static) {
        self.shared.stack.lock().unwrap().fast.push(Box::new(job));
        self.shared.ready.notify_one();
    }

    pub fn workers(&self) -> usize {
        self.workers
    }

    /// Cuántos trabajos esperan, de los dos carriles. Para diagnóstico.
    pub fn pending(&self) -> usize {
        let queues = self.shared.stack.lock().unwrap();
        queues.fast.len() + queues.slow.len()
    }
}

impl Default for ThumbPool {
    fn default() -> Self {
        Self::new()
    }
}

/// El bucle de un trabajador. No termina: vive lo que vive el proceso.
fn work(shared: &Arc<Shared>) {
    loop {
        let job = {
            let mut stack = shared.stack.lock().unwrap();
            loop {
                match stack.pop() {
                    Some(job) => break job,
                    /* `wait` en bucle y no un `if`: un `Condvar` puede
                     * despertar sin que nadie lo haya avisado, y sacar de
                     * una pila vacía entonces entraría en pánico. */
                    None => stack = shared.ready.wait(stack).unwrap(),
                }
            }
        };

        /* El pánico de un trabajo no se lleva por delante al trabajador.
         *
         * Sin esto, un archivo que hiciera entrar en pánico al
         * decodificador dejaría el pool con un hilo menos **para
         * siempre**, y la galería se iría volviendo lenta sin que nada lo
         * explicara. Los cuatro archivos malos de una tarjeta vieja
         * bastarían para quedarse sin pool.
         *
         * En release esto no llega a correr: `panic = "abort"` en el
         * perfil de `Cargo.toml` convierte cualquier pánico en un cierre
         * del proceso. Se queda porque protege el build de desarrollo,
         * que es donde se prueban archivos raros, y porque documenta que
         * perder un trabajador no es aceptable. */
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(job));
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
fn default_workers() -> usize {
    available_parallelism().map(|n| n.get() / 2).unwrap_or(1).max(1)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::mpsc;
    use std::time::Duration;

    /// Cuánto se espera como mucho a que el pool haga algo. Generoso:
    /// una máquina de CI cargada puede tardar, y un test que parpadea es
    /// peor que no tenerlo.
    const PATIENCE: Duration = Duration::from_secs(5);

    #[test]
    fn every_submitted_job_runs() {
        let pool = ThumbPool::with_workers(3);
        let (tx, rx) = mpsc::channel();

        for i in 0..20 {
            let tx = tx.clone();
            pool.submit(move || tx.send(i).unwrap());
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
        let pool = ThumbPool::with_workers(2);

        let live = Arc::new(AtomicUsize::new(0));
        let peak = Arc::new(AtomicUsize::new(0));
        let (tx, rx) = mpsc::channel();

        for _ in 0..30 {
            let (live, peak, tx) = (Arc::clone(&live), Arc::clone(&peak), tx.clone());
            pool.submit(move || {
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
        let pool = ThumbPool::with_workers(1);

        let (gate_tx, gate_rx) = mpsc::channel::<()>();
        let (started_tx, started_rx) = mpsc::channel::<()>();
        let (order_tx, order_rx) = mpsc::channel::<u8>();

        // Ocupa al único trabajador hasta que se le abra la puerta.
        pool.submit(move || {
            started_tx.send(()).unwrap();
            gate_rx.recv().unwrap();
        });
        started_rx.recv_timeout(PATIENCE).expect("el trabajador no arrancó");

        for i in 1..=3u8 {
            let order_tx = order_tx.clone();
            pool.submit(move || order_tx.send(i).unwrap());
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
        let pool = ThumbPool::with_workers(1);

        let (gate_tx, gate_rx) = mpsc::channel::<()>();
        let (started_tx, started_rx) = mpsc::channel::<()>();
        let (order_tx, order_rx) = mpsc::channel::<&'static str>();

        // Ocupa al único trabajador hasta que se le abra la puerta.
        pool.submit(move || {
            started_tx.send(()).unwrap();
            gate_rx.recv().unwrap();
        });
        started_rx.recv_timeout(PATIENCE).expect("el trabajador no arrancó");

        // Tres lentos encolados ANTES que el rápido.
        for _ in 0..3 {
            let tx = order_tx.clone();
            pool.submit(move || tx.send("lento").unwrap());
        }

        let tx = order_tx.clone();
        pool.submit_first(move || tx.send("rapido").unwrap());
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
        let pool = ThumbPool::with_workers(2);
        let (tx, rx) = mpsc::channel();

        for _ in 0..10 {
            let tx = tx.clone();
            pool.submit(move || tx.send(()).unwrap());
        }
        for _ in 0..10 {
            let tx = tx.clone();
            pool.submit_first(move || tx.send(()).unwrap());
        }
        drop(tx);

        for _ in 0..20 {
            rx.recv_timeout(PATIENCE).expect("alguien se quedó sin servir");
        }
    }

    #[test]
    fn a_job_that_panics_does_not_cost_a_worker() {
        let pool = ThumbPool::with_workers(1);

        pool.submit(|| panic!("un archivo imposible"));

        let (tx, rx) = mpsc::channel();
        pool.submit(move || tx.send("vivo").unwrap());

        assert_eq!(
            rx.recv_timeout(PATIENCE).ok(),
            Some("vivo"),
            "el pánico se llevó al trabajador por delante"
        );
    }

    #[test]
    fn there_is_always_at_least_one_worker() {
        assert_eq!(ThumbPool::with_workers(0).workers(), 1);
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
