/* Los eventos de la ejecución. Espejo de `app/events.rs`.
 *
 * `import:error` lleva el código, no la frase — igual que `scan:error`,
 * y por la misma razón: se emite una vez por archivo fallido.
 */

export type FileOutcome = "copied" | "skipped" | "failed";

/** Lo que la interfaz decide para un conflicto. */
export type Resolution = "skip" | "replace" | "keepBoth";

/** Cuánto lleva la preparación de un plan que todavía no existe. */
export interface ImportPlanning {
  requestId: string;
  done: number;
  total: number;
}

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
  /** Lo que se va a copiar en total. */
  allBytes: number;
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
