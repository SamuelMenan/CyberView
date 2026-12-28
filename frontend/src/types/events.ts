/* Todo lo que Rust cuenta por su cuenta, con lo que trae cada aviso.
 * Espejo de `app/events.rs`; `tests/contract.rs` compara los nombres. */

import type { DrivesChanged, ScanBatch, ScanCamera, ScanDetails, ScanError, ScanFinished, ScanProgress, ScanStarted } from "./ipc";
import type { ImportError, ImportFile, ImportFinished, ImportPlanning, ImportProgress } from "./importRun";

export interface EventPayloads {
  "scan:started": ScanStarted;
  "scan:batch": ScanBatch;
  "scan:progress": ScanProgress;
  "scan:finished": ScanFinished;
  "scan:camera": ScanCamera;
  "scan:details": ScanDetails;
  "scan:error": ScanError;
  "import:planning": ImportPlanning;
  "import:file": ImportFile;
  "import:progress": ImportProgress;
  "import:error": ImportError;
  "import:finished": ImportFinished;
  "playable:progress": { jobId: string; fraction: number };
  "playable:ready": { jobId: string; path: string };
  "playable:error": { jobId: string; code: string; detail: string | null };
  "drives:changed": DrivesChanged;
  "window:busy": Record<string, never>;
}

export type EventHandlers = { [Name in keyof EventPayloads]?: (payload: EventPayloads[Name]) => void };
