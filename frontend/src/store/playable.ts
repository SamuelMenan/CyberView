/* La copia reproducible del vídeo que se está mirando.
 *
 * # Por qué un store y no estado del visor
 *
 * Por la misma razón que `store/playback.ts`: lo que cruza de una pantalla
 * a otra es del programa, no de la pantalla. Aquí quien más lo necesita es
 * el **pie del chasis** — mientras se prepara la copia, la franja de
 * estado y la barra de transporte tienen que decir qué está pasando, y el
 * pie no sabe nada del visor.
 *
 * # Qué guarda
 *
 * Una sola conversión: la del archivo que está abierto. Preparar en
 * segundo plano todos los vídeos de la tarjeta se descartó a propósito —
 * son gigas y horas de ventilador para vídeos que quizá nadie mire.
 */

import { create } from "zustand";

import {
  cancelPlayable,
  preparePlayable,
  subscribeToPlayable,
  type PlayableHandlers,
} from "../services/playable";

export type PlayableStatus = "idle" | "preparing" | "ready" | "failed";

interface PlayableState {
  /** El vídeo ORIGINAL para el que se prepara la copia. */
  path: string | null;
  status: PlayableStatus;
  /** 0–1 mientras se prepara. */
  fraction: number;
  /** La ruta de la copia ya hecha, para pedírsela a `cvmedia://`. */
  copy: string | null;
  /**
   * Por qué falló, con el paso y el HRESULT.
   *
   * NO se enseña en el visor —`AGENTS.md` prohíbe sacar un error técnico
   * a la pantalla— y solo llega en compilación de desarrollo. Lo lee la
   * sonda `Ctrl+Shift+M`, que es donde una captura vale como prueba.
   */
  error: string | null;

  /**
   * Pide la copia de `path` si no se ha pedido ya.
   *
   * Idempotente a propósito: lo llama un efecto del visor, y un efecto se
   * vuelve a ejecutar por motivos que no tienen nada que ver con esto.
   */
  ensure: (path: string) => void;
  /** Suelta lo que haya: al cerrar el visor o al pasar de archivo. */
  reset: () => void;
}

const IDLE = {
  path: null,
  status: "idle" as const,
  fraction: 0,
  copy: null,
  error: null,
};

/* Fuera del store, como el elemento de `playback.ts`: son cabos de los que
 * tirar, no estado que nadie pinte. */
let unlisten: (() => void) | null = null;
let job: string | null = null;

function release(): void {
  unlisten?.();
  unlisten = null;

  if (job !== null) {
    void cancelPlayable(job);
    job = null;
  }
}

/* Un error, en una línea legible.
 *
 * `String(error)` daba `[object Object]`: lo que rechaza el comando es un
 * `CvError` normalizado —`{code, message}`— y no un `Error`. Un panel de
 * diagnóstico que dice "object Object" no diagnostica nada. */
function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export const usePlayable = create<PlayableState>((set, get) => ({
  ...IDLE,

  ensure: (path) => {
    /* Ya se está haciendo o ya está hecha para este archivo. */
    if (get().path === path && get().status !== "idle") return;

    release();
    set({ ...IDLE, path, status: "preparing" });

    const handlers: PlayableHandlers = {
      /* Cada evento comprueba que sigue siendo el archivo de ahora. Sin
       * esto, una respuesta que llega tarde pisa la pantalla del vídeo
       * siguiente — el mismo cuidado que tiene `useMetadata`. */
      onProgress: (fraction) => {
        if (get().path !== path) return;
        set({ fraction });
      },
      onReady: (copy) => {
        if (get().path !== path) return;
        set({ status: "ready", copy, fraction: 1 });
      },
      onError: (detail) => {
        if (get().path !== path) return;
        set({ status: "failed", error: detail });
      },
    };

    /* Escuchar ANTES de pedir, y este orden es el arreglo.
     *
     * `prepare_playable` arranca la conversión y después devuelve el id,
     * así que suscribirse con el id en la mano llega tarde: los tres
     * `listen()` son tres idas y vueltas por IPC, y con la galería
     * generando miniaturas pueden tardar más que la conversión entera.
     * `playable:ready` se emitía al vacío y esto se quedaba en
     * `preparing` con la barra a cero para siempre. */
    void subscribeToPlayable(handlers)
      .then(async (subscription) => {
        /* Se cambió de vídeo mientras se montaban los oyentes. */
        if (get().path !== path) {
          subscription.unlisten();
          return;
        }
        unlisten = subscription.unlisten;

        const started = await preparePlayable(path);

        if (get().path !== path) {
          /* Se cambió de vídeo mientras se pedía: se para lo que se acaba
           * de arrancar en vez de dejarlo corriendo. */
          if (started.path === null) await cancelPlayable(started.jobId);
          return;
        }

        if (started.path !== null) {
          /* Ya estaba hecha: no hay trabajo ni eventos que esperar. */
          set({ status: "ready", copy: started.path, fraction: 1 });
          return;
        }

        job = started.jobId;
        subscription.attach(started.jobId);
      })
      .catch((error: unknown) => {
        if (get().path !== path) return;
        /* Esto es el comando rechazando, no la conversión fallando: el
         * trabajo no llegó ni a empezar. Se distingue en el panel, que es
         * media respuesta cuando no aparece ni `PREPARING PICTURE`. */
        set({ status: "failed", error: `comando: ${describe(error)}` });
      });
  },

  reset: () => {
    release();
    set(IDLE);
  },
}));
