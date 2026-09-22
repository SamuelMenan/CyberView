/* El estado de la biblioteca: lo que hay y lo que se está escaneando.
 *
 * `PLAN.md` §3 pone el store fuera de `hooks/` a propósito: este estado
 * es global y atraviesa funcionalidades. Esconderlo en un hook acabaría
 * en prop drilling.
 *
 * Aquí **no** se llama a `invoke()` ni se escucha a Tauri: eso es de
 * `services/`. Este módulo recibe lo que la vista le pasa y lo acumula.
 * La separación es lo que permite probarlo sin doblar nada.
 */

import { create } from "zustand";

import { byCaptureDate } from "../utils/sort";
import type { MediaItem, ScanTotals } from "../types/media";

export type ScanStatus = "idle" | "scanning" | "complete" | "cancelled";

/** Una entrada ilegible. Se guarda el código, no una frase. */
export interface SkippedEntry {
  path: string | null;
  code: string;
}

interface LibraryState {
  status: ScanStatus;
  /** El escaneo vivo, o `null`. Es lo que hace falta para cancelar. */
  scanId: string | null;
  root: string | null;
  items: MediaItem[];
  totals: ScanTotals;
  skipped: SkippedEntry[];
  /**
   * Qué cámara hizo estas fotos, o `null` si no se sabe.
   *
   * Llega DESPUÉS de `finishScan`, en su propio evento: deducirlo son
   * veinte lecturas de EXIF y no debe retrasar el SCAN COMPLETE. La
   * interfaz enseña `SD CARD` mientras tanto, que es lo que manda el
   * SPEC §27 cuando no se sabe.
   */
  cameraModel: string | null;

  startScan: (scanId: string, root: string) => void;
  addBatch: (items: MediaItem[]) => void;
  setProgress: (progress: Pick<ScanTotals, "dirs" | "files" | "bytes">) => void;
  addSkipped: (entry: SkippedEntry) => void;
  setCameraModel: (model: string | null) => void;
  finishScan: (totals: ScanTotals) => void;
  reset: () => void;
}

const EMPTY_TOTALS: ScanTotals = {
  dirs: 0,
  files: 0,
  bytes: 0,
  skipped: 0,
  cancelled: false,
};

export const useLibrary = create<LibraryState>((set) => ({
  status: "idle",
  scanId: null,
  root: null,
  items: [],
  totals: EMPTY_TOTALS,
  skipped: [],
  cameraModel: null,

  /* Arrancar limpia lo anterior. Acumular dos escaneos en la misma
   * cuadrícula mezclaría dos tarjetas, y el usuario no vería de dónde
   * salió cada foto. */
  startScan: (scanId, root) =>
    set({
      status: "scanning",
      scanId,
      root,
      items: [],
      totals: EMPTY_TOTALS,
      skipped: [],
      cameraModel: null,
    }),

  /* Los lotes se concatenan sin ordenar. `PLAN.md` §2.2: se ordena una
   * vez al final, no 25 veces durante el escaneo. Ese final es
   * `finishScan`, que es donde llevaba sin estar desde el principio. */
  addBatch: (items) => set((s) => ({ items: s.items.concat(items) })),

  setProgress: (progress) => set((s) => ({ totals: { ...s.totals, ...progress } })),

  addSkipped: (entry) => set((s) => ({ skipped: s.skipped.concat(entry) })),

  setCameraModel: (cameraModel) => set({ cameraModel }),

  /* El escaneo termina aunque lo hayan cancelado: los totales son
   * válidos, son lo que se alcanzó a ver.
   *
   * Y es aquí donde se ordena, la única vez. Un escaneo cancelado también:
   * lo que se alcanzó a ver se enseña en su orden, no en el que quedó a
   * medias. */
  finishScan: (totals) =>
    set((s) => ({
      status: totals.cancelled ? "cancelled" : "complete",
      scanId: null,
      totals,
      items: byCaptureDate(s.items),
    })),

  reset: () =>
    set({
      status: "idle",
      scanId: null,
      root: null,
      items: [],
      totals: EMPTY_TOTALS,
      skipped: [],
      cameraModel: null,
    }),
}));
