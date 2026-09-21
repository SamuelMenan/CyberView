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
 */

import { create } from "zustand";

interface PlaybackState {
  /** Hay un vídeo montado y listo para mandarle algo. */
  active: boolean;
  playing: boolean;
  /** Segundos. `duration` es 0 mientras no se conozca. */
  position: number;
  duration: number;

  /** El visor engancha su `<video>` al montarlo, y `null` al soltarlo. */
  attach: (element: HTMLVideoElement | null) => void;
  /** Lo que informa el elemento desde sus propios eventos. */
  report: (patch: { playing?: boolean; position?: number; duration?: number }) => void;

  toggle: () => void;
  /** Salta a una fracción 0–1 de la duración. */
  seekTo: (fraction: number) => void;
}

const IDLE = { active: false, playing: false, position: 0, duration: 0 };

/* El mando a distancia. Fuera del store a propósito: ver la cabecera. */
let element: HTMLVideoElement | null = null;

export const usePlayback = create<PlaybackState>((set, get) => ({
  ...IDLE,

  attach: (next) => {
    element = next;
    /* Al soltar se vuelve a cero, y hace falta: si no, el pie se quedaría
     * enseñando el tiempo del vídeo anterior encima de una foto. */
    set(next === null ? IDLE : { ...IDLE, active: true });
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
}));
