/* Lo que cruza el IPC: los eventos, y el error que devuelve un comando.
 *
 * El contrato del escaneo está en `PLAN.md` §2.2 y lo emite
 * `src-tauri/src/commands/scan.rs`; el de las unidades, en §6. Si cambia
 * un payload, se cambia en los dos sitios a la vez: no hay forma de que
 * el compilador lo note.
 */

import type { Drive, MediaItem, ScanTotals } from "./media";

/** Los nombres de evento, en un solo sitio para no escribirlos a mano. */
export const SCAN_EVENTS = {
  started: "scan:started",
  batch: "scan:batch",
  progress: "scan:progress",
  finished: "scan:finished",
  error: "scan:error",
} as const;

export interface ScanStarted {
  scanId: string;
  root: string;
}

export interface ScanBatch {
  scanId: string;
  items: MediaItem[];
}

export interface ScanProgress {
  scanId: string;
  dirs: number;
  files: number;
  bytes: number;
}

export interface ScanFinished {
  scanId: string;
  totals: ScanTotals;
  /**
   * Sale del EXIF, que todavía no se lee, así que hoy siempre es `null`.
   * El SPEC §27 dice que sin detección se muestre `SD CARD` y que no se
   * finja detección de hardware.
   */
  cameraModel: string | null;
}

/**
 * Una entrada que no se pudo leer. Llega el código, no la frase: esto se
 * emite una vez por archivo ilegible y la traducción es cosa de
 * `strings.ts`.
 */
export interface ScanError {
  scanId: string;
  path: string | null;
  code: string;
}

/**
 * Lo que rechaza un comando. Es exactamente lo que serializa `CvError`:
 * `detail` y las rutas no cruzan el IPC por construcción.
 */
export interface CvErrorPayload {
  code: string;
  message: string;
}

/* ── Las unidades ───────────────────────────────────────────────────────
 * Un solo evento, y lo emite `src-tauri/src/commands/drives.rs` solo
 * cuando el conjunto cambia (`PLAN.md` §6). Misma advertencia que arriba:
 * si cambia el payload, se cambia en los dos sitios.
 */

export const DRIVE_EVENTS = {
  changed: "drives:changed",
} as const;

export interface DrivesChanged {
  drives: Drive[];
}
