/* La reproducción del vídeo que hay abierto en el visor.
 *
 * # Por qué un store y no estado del visor
 *
 * Porque los mandos y el vídeo viven en sitios distintos del aparato. El
 * `<video>` está en el escenario y el transporte —el pomo redondo y la
 * barra verde— está al pie del chasis, fuera de la vista. En la
 * referencia esos mandos son los del reproductor, y tenerlos ahí mientras
 * el vídeo se controla en otra parte sería dibujar un aparato que no está
 * conectado a sí mismo.
 *
 * Es el mismo reparto que `store/importRun.ts`: lo que cruza de una
 * pantalla a otra es del programa, no de la pantalla.
 *
 * # Por qué el elemento vive FUERA del store
 *
 * Un `HTMLVideoElement` no es estado que nadie pinte: es un mando a
 * distancia. Metiéndolo dentro, cada `attach` re-renderizaría a todo el
 * que escuche el store para guardar algo que nadie lee. Fuera, el store
 * guarda solo números y booleanos, que es lo que la interfaz dibuja.
 *
 * # Quién cuenta el tiempo
 *
 * El propio elemento, por sus eventos. No hay aquí ningún `setInterval`
 * midiendo por su cuenta: un contador paralelo se desincroniza en cuanto
 * el vídeo se atasca cargando, y entonces la barra dice una cosa y la
 * imagen otra.
 *
 * # Por qué el volumen NO se reinicia al cambiar de vídeo
 *
 * Porque es del aparato, no del archivo. `attach` devuelve a cero la
 * posición, la duración y el estado de marcha —todo eso sí es de este
 * vídeo— pero el mando del volumen se queda donde lo dejó quien lo movió.
 * Un reproductor que vuelve al 100 % en cada pista es un reproductor que
 * grita cada vez que pasas de archivo.
 *
 * Dura la sesión y no se guarda en disco. `services/settings.ts` es para
 * preferencias de producto, y un mando que se mueve cinco veces por
 * minuto no es eso.
 */

import { create } from "zustand";

import { noteSound, readSound } from "../services/memory";

/**
 * Lo que saltan `◀◀` y `▶▶`, en segundos.
 *
 * Diez es el salto de cualquier reproductor y el que la mano ya tiene
 * aprendido. Vive aquí —al lado de `skip`, que es quien lo aplica— y no
 * en el pie, para que no acabe habiendo un botón que salta 10 y un atajo
 * de teclado que salta 5.
 */
export const SKIP_SECONDS = 10;

interface PlaybackState {
  /** Hay un vídeo montado y listo para mandarle algo. */
  active: boolean;
  playing: boolean;
  /** De dónde sale lo que suena. */
  source: string;
  /** Segundos. `duration` es 0 mientras no se conozca. */
  position: number;
  duration: number;

  /** 0–1. Sobrevive al cambio de vídeo: ver la cabecera. */
  volume: number;
  muted: boolean;
  /** Se conserva de un vídeo al siguiente. */
  rate: number;
  /** Fotogramas por segundo del que está puesto. */
  frameRate: number;

  /** El visor engancha su `<video>` al montarlo, y `null` al soltarlo. */
  attach: (element: HTMLVideoElement | null) => void;
  /** Lo que informa el elemento desde sus propios eventos. */
  report: (patch: { playing?: boolean; position?: number; duration?: number; frameRate?: number }) => void;

  toggle: () => void;
  /** Para y vuelve al principio, que es lo que distingue paro de pausa. */
  stop: () => void;
  /** Salta a una fracción 0–1 de la duración. */
  seekTo: (fraction: number) => void;
  /** Adelanta o retrasa tantos segundos, sin salirse del vídeo. */
  skip: (seconds: number) => void;
  /** Pone el mando en 0–1. Mover el mando quita el silencio. */
  setVolume: (value: number) => void;
  toggleMute: () => void;
  setRate: (rate: number) => void;
  /** Se para y avanza un fotograma, o lo retrocede. */
  stepFrame: (delta: 1 | -1) => void;
  /** Desde el principio, en marcha. */
  restart: () => void;
}

/* Lo que es de ESTE vídeo y vuelve a cero al cambiar de archivo. El
 * volumen no está aquí a propósito: `set` es una fusión, así que lo que
 * no se nombra sobrevive. */
const FRAME_RATE = 30;
const IDLE = { frameRate: FRAME_RATE, active: false, source: "", playing: false, position: 0, duration: 0 };

/* El mando a distancia. Fuera del store a propósito: ver la cabecera. */
let element: HTMLVideoElement | null = null;

export const usePlayback = create<PlaybackState>((set, get) => ({
  ...IDLE,
  ...readSound(),
  rate: 1,

  attach: (next) => {
    element = next;
    /* Un `<video>` nace al 100 % y sin silenciar, así que el mando hay que
     * volcárselo: si no, el chasis diría media barra y el altavoz sonaría
     * a tope, que es la clase de mentira que este pie evita. */
    if (next !== null) {
      const { volume, muted, rate } = get();
      /* El de partida también: el navegador vuelve a él al cargar. */
      next.defaultPlaybackRate = rate;
      next.playbackRate = rate;
      next.volume = volume;
      next.muted = muted;
    }
    /* Al soltar se vuelve a cero, y hace falta: si no, el pie se quedaría
     * enseñando el tiempo del vídeo anterior encima de una foto. */
    set(next === null ? IDLE : { ...IDLE, active: true, source: next.src });
  },

  report: (patch) => set(patch),

  toggle: () => {
    if (element === null) return;

    if (element.paused) {
      /* `play()` devuelve una promesa que se RECHAZA si el navegador
       * bloquea la reproducción. Sin el catch sale un error no capturado
       * en consola por cada intento, que es ruido que luego esconde uno
       * de verdad. El estado no se toca aquí: lo dirá el evento `play`. */
      void element.play().catch(() => {});
      return;
    }
    element.pause();
  },

  /* Paro no es pausa: vuelve al principio. La diferencia es justo lo que
   * justifica que haya dos botones, y en la referencia hay dos.
   *
   * La posición se adelanta aquí en vez de esperar al evento, igual que
   * en `seekTo`: un archivo grande tarda en buscar, y la barra se
   * quedaría unos fotogramas donde estaba después de pulsar PARAR. */
  stop: () => {
    if (element === null) return;
    element.pause();
    element.currentTime = 0;
    set({ position: 0 });
  },

  seekTo: (fraction) => {
    const { duration } = get();
    if (element === null || duration === 0) return;

    const clamped = Math.min(1, Math.max(0, fraction));
    element.currentTime = clamped * duration;
    /* Se adelanta la posición en vez de esperar al evento: `seeking` en un
     * archivo grande tarda lo bastante como para que la barra pegue un
     * tirón hacia atrás justo después de soltarla. */
    set({ position: clamped * duration });
  },

  /* El salto va por SEGUNDOS y no por fracción, al revés que la barra.
   *
   * Un 5 % de un clip de seis segundos son tres décimas —no se nota— y de
   * uno de cuatro minutos son doce segundos. Lo que quien pulsa ◀◀ espera
   * es siempre el mismo salto, y por eso el mando de la referencia está
   * separado de la barra: son dos gestos distintos. */
  skip: (seconds) => {
    const { duration, position } = get();
    if (element === null || duration === 0) return;

    /* Recortado a los dos extremos: pasarse del final hace que Chromium
     * dispare `ended` y el vídeo se quede parado en negro, que no es lo
     * que pide un botón de avanzar. */
    const at = Math.min(duration, Math.max(0, position + seconds));
    element.currentTime = at;
    set({ position: at });
  },

  setVolume: (value) => {
    const volume = Math.min(1, Math.max(0, value));
    /* Subir el mando quita el silencio. Quien lo mueve quiere oír algo, y
     * una barra que sube sobre un altavoz mudo sería un mando que no
     * manda. Arrastrarlo hasta el cero no lo enciende, claro. */
    const muted = volume === 0 ? get().muted : false;

    if (element !== null) {
      element.volume = volume;
      element.muted = muted;
    }
    set({ volume, muted });
    noteSound({ volume, muted });
  },

  toggleMute: () => {
    const muted = !get().muted;
    /* Quitar el silencio con el mando en el cero no devolvería el sonido,
     * y el botón parecería roto. Se sube a la mitad, que es un valor
     * audible sin sobresaltar. */
    const volume = !muted && get().volume === 0 ? 0.5 : get().volume;

    if (element !== null) {
      element.muted = muted;
      element.volume = volume;
    }
    set({ muted, volume });
    noteSound({ volume, muted });
  },

  setRate: (rate) => {
    if (element !== null) {
      element.defaultPlaybackRate = rate;
      element.playbackRate = rate;
    }
    set({ rate });
  },

  stepFrame: (delta) => {
    const { duration, frameRate } = get();
    if (element === null || duration === 0) return;
    element.pause();
    /* Al centro del fotograma: en el borde, el redondeo repite el mismo. */
    const frame = Math.floor(element.currentTime * frameRate + 0.01) + delta;
    const at = Math.min(duration, Math.max(0, (frame + 0.5) / frameRate));
    element.currentTime = at;
    set({ position: at });
  },

  restart: () => {
    if (element === null) return;
    element.currentTime = 0;
    void element.play().catch(() => {});
  },
}));
