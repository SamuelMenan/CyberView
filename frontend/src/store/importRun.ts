/* La ejecución de un plan de importación.
 *
 * Era un hook con `useState` dentro de `ImportView`, y eso tenía dos
 * consecuencias que no se ven hasta que copias cuatrocientos archivos:
 *
 * 1. Al salir de la vista se perdía el avance. La copia seguía —está en
 *    Rust y no depende de que haya una pantalla delante— pero volver a
 *    entrar mostraba "idle" sobre una operación en marcha.
 * 2. La franja de estado del chasis decía SCAN COMPLETE mientras el
 *    programa copiaba, porque `useShellFoot` solo sabía del escaneo. El
 *    pie es donde el aparato dice qué está haciendo; que se quede
 *    hablando de lo anterior es peor que no decir nada.
 *
 * Como store, el avance es del PROGRAMA y no de una pantalla, que es lo
 * que era desde el principio. `PLAN.md` §3 pone aquí justamente lo que
 * cruza de una función a otra.
 *
 * El listener se suelta al terminar, como antes. Ya no hace falta
 * soltarlo al desmontar nada: no hay nada que desmontar.
 */

import { create } from "zustand";

import { cancelImport, executeImport, subscribeToImport } from "../services/import";
import type { CvErrorPayload } from "../types/ipc";
import type { ImportSummary, Resolution } from "../types/importRun";
import { useLibrary } from "./library";

export type RunStatus = "idle" | "running" | "done";

interface ImportRunState {
  status: RunStatus;
  done: number;
  total: number;
  bytes: number;
  /** Nombres de archivo que fallaron, para el resumen. */
  failures: string[];
  summary: ImportSummary | null;
  error: CvErrorPayload | null;
  /** `sources` dice de qué archivo de la tarjeta sale cada entrada. */
  start: (planId: string, resolutions: Record<string, Resolution>, options?: { verify: boolean; sources: ReadonlyMap<string, string> }) => void;
  cancel: () => void;
  /** Olvidar el resultado anterior al replanificar. */
  reset: () => void;
}

const IDLE = {
  status: "idle" as RunStatus,
  done: 0,
  total: 0,
  bytes: 0,
  failures: [] as string[],
  summary: null,
  error: null,
};

/* Fuera del store: son cosas del transporte, no estado que nadie pinte.
 * Meterlas dentro obligaría a re-renderizar por guardar una función. */
let unlisten: (() => void) | null = null;
let running: string | null = null;

function stopListening(): void {
  unlisten?.();
  unlisten = null;
}

export const useImportRun = create<ImportRunState>((set) => ({
  ...IDLE,

  start: (planId, resolutions, { verify, sources } = { verify: false, sources: new Map() }) => {
    /* Dos copias a la vez escribirían en el mismo estado y la barra
     * saltaría entre las dos. */
    if (running !== null) return;

    set({ ...IDLE, status: "running" });
    running = planId;

    /* Se escucha ANTES de arrancar, como en el escaneo: aquí el id ya se
     * conoce, así que no hace falta buffer, pero sí llegar a tiempo — un
     * plan de tres archivos termina en milisegundos. */
    const copied = new Set<string>();
    void subscribeToImport(planId, {
      onFile: ({ entryId, outcome }) => {
        const source = sources.get(entryId);
        if (outcome === "copied" && source !== undefined) copied.add(source);
      },
      onProgress: ({ done, total, bytes }) => set({ done, total, bytes }),
      onError: ({ fileName }) =>
        set((state) => ({ failures: state.failures.concat(fileName) })),
      onFinished: ({ summary }) => {
        set({ summary, status: "done" });
        useLibrary.getState().markImported(copied);
        running = null;
        stopListening();
      },
    })
      .then((off) => {
        unlisten = off;
        return executeImport(planId, resolutions, verify);
      })
      .catch((error: CvErrorPayload) => {
        stopListening();
        running = null;
        set({ status: "idle", error });
      });
  },

  cancel: () => {
    const planId = running;
    if (planId === null) return;

    void cancelImport(planId).catch((error: CvErrorPayload) => set({ error }));
  },

  reset: () => {
    /* Solo si no hay nada en marcha: borrar el estado a media copia
     * dejaría los eventos escribiendo sobre un contador ya reiniciado. */
    if (running !== null) return;
    set(IDLE);
  },
}));
