/* Los eventos de la ejecución. Espejo de `commands/import.rs`.
 *
 * `import:error` lleva el código, no la frase — igual que `scan:error`,
 * y por la misma razón: se emite una vez por archivo fallido.
 */

export const IMPORT_EVENTS = {
  file: "import:file",
  progress: "import:progress",
  error: "import:error",
  finished: "import:finished",
} as const;

export type FileOutcome = "copied" | "skipped" | "failed";

/** Lo que la interfaz decide para un conflicto. */
export type Resolution = "skip" | "replace" | "keepBoth";

export interface ImportFile {
  planId: string;
  entryId: string;
  outcome: FileOutcome;
}

export interface ImportProgress {
  planId: string;
  done: number;
  total: number;
  bytes: number;
}

export interface ImportError {
  planId: string;
  entryId: string;
  fileName: string;
  code: string;
}

export interface ImportSummary {
  copied: number;
  skipped: number;
  failed: number;
  /** Bytes copiados de verdad, no los planeados. */
  bytes: number;
  cancelled: boolean;
}

export interface ImportFinished {
  planId: string;
  summary: ImportSummary;
}
