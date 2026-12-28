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
  /** Lo que queda libre en ese disco. `null` si no se sabe. */
  freeBytes: number | null;
  entries: ImportEntry[];
  totals: ImportTotals;
}

/**
 * El veredicto del nivel 3: lo que dice mirar el contenido.
 *
 * `sampled` es lo importante y por eso viaja: para un vídeo de más de
 * 256 MB solo se leen el tamaño y las dos puntas (`PLAN.md` §11), y eso
 * es un indicio muy fuerte, no una prueba. La pantalla lo dice tal cual.
 * Llamar "idénticos" a dos archivos de los que se han mirado dos megas de
 * ochocientos sería mentir sobre lo único que este programa promete.
 */
export interface Verification {
  id: string;
  identical: boolean;
  sampled: boolean;
}
