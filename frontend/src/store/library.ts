/* El estado de la biblioteca: lo que hay y lo que se está escaneando.
 *
 * `PLAN.md` §3 pone el store aparte a propósito: este estado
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
import type { ItemDetails } from "../types/metadata";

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

  /** Fecha de captura, medidas y duración: llegan por tandas, después. */
  details: ReadonlyMap<string, ItemDetails>;
  /** Ya han llegado todas. Hasta entonces no se ordena por ellas: la
   * cuadrícula se estaría moviendo debajo del ratón. */
  detailed: boolean;

  startScan: (scanId: string, root: string) => void;
  addBatch: (items: MediaItem[]) => void;
  setProgress: (progress: Pick<ScanTotals, "dirs" | "files" | "bytes">) => void;
  addSkipped: (entry: SkippedEntry) => void;
  setCameraModel: (model: string | null) => void;
  addDetails: (items: ItemDetails[], done: boolean) => void;
  setRatings: (ratings: ReadonlyMap<string, number>) => void;
  setTurns: (turns: ReadonlyMap<string, number>) => void;
  /** Las rutas que se acaban de copiar al PC. */
  markImported: (paths: ReadonlySet<string>) => void;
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

/** Los que no cambian siguen siendo el mismo objeto: sus celdas no se repintan. */
function withField(items: MediaItem[], field: "rating" | "turns", values: ReadonlyMap<string, number>): MediaItem[] {
  return items.map((item) => {
    const value = values.get(item.id);
    return value === undefined || value === item[field] ? item : { ...item, [field]: value };
  });
}

const NO_DETAILS: ReadonlyMap<string, ItemDetails> = new Map();

export const useLibrary = create<LibraryState>((set) => ({
  status: "idle",
  scanId: null,
  root: null,
  items: [],
  totals: EMPTY_TOTALS,
  skipped: [],
  cameraModel: null,
  details: NO_DETAILS,
  detailed: false,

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
      details: NO_DETAILS,
      detailed: false,
    }),

  /* Los lotes se concatenan sin ordenar. `PLAN.md` §2.2: se ordena una
   * vez al final, no 25 veces durante el escaneo. Ese final es
   * `finishScan`, que es donde llevaba sin estar desde el principio. */
  addBatch: (items) => set((s) => ({ items: s.items.concat(items) })),

  setProgress: (progress) => set((s) => ({ totals: { ...s.totals, ...progress } })),

  addSkipped: (entry) => set((s) => ({ skipped: s.skipped.concat(entry) })),

  setCameraModel: (cameraModel) => set({ cameraModel }),
  addDetails: (items, detailed) => set((s) => ({
    detailed,
    details: items.length === 0 ? s.details : new Map([...s.details, ...items.map((entry) => [entry.id, entry] as const)]),
  })),
  setRatings: (ratings) => set((s) => ({ items: withField(s.items, "rating", ratings) })),
  setTurns: (turns) => set((s) => ({ items: withField(s.items, "turns", turns) })),
  markImported: (paths) => set((s) => ({
    items: s.items.map((item) => (item.imported || !paths.has(item.path) ? item : { ...item, imported: true })),
  })),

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
      details: NO_DETAILS,
      detailed: false,
    }),
}));
