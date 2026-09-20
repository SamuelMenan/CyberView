/* El espejo de `import::planner` en Rust.
 *
 * El plan viaja entero para poder enseñarlo, pero **la copia que manda
 * es la de Rust**. Cuando exista `execute_import`, recibirá un id y unas
 * resoluciones, nunca rutas de destino: si el otro lado pudiera mandar
 * rutas, un bug en la página bastaría para escribir donde no se debe.
 */

export type ImportStatus = "new" | "conflict" | "identicalDuplicate";

export interface ExistingFile {
  size: number;
  modified: number | null;
}

export interface ImportEntry {
  id: string;
  source: string;
  destination: string;
  fileName: string;
  size: number;
  modified: number | null;
  status: ImportStatus;
  /** Solo cuando ya hay algo en el destino. */
  existing: ExistingFile | null;
}

export interface ImportTotals {
  new: number;
  conflicts: number;
  duplicates: number;
  /** Entradas ilegibles. No abortan el plan. */
  skipped: number;
  /** Lo que se copiaría de verdad: los duplicados idénticos no cuentan. */
  bytes: number;
}

export interface ImportPlan {
  id: string;
  destinationRoot: string;
  entries: ImportEntry[];
  totals: ImportTotals;
}
