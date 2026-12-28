import type { ImportPlan } from "../../types/import";
import type { Resolutions } from "./useDecisions";

/** Lo que ocupará la copia de más, con lo decidido hasta ahora. */
export function bytesNeeded(plan: ImportPlan, resolutions: Resolutions): number {
  return plan.entries.reduce((sum, entry) => {
    if (entry.status === "new") return sum + entry.size;
    const choice = resolutions[entry.id] ?? "skip";
    if (choice === "keepBoth") return sum + entry.size;
    // Al sustituir, lo que había deja su sitio.
    if (choice === "replace") return sum + entry.size - (entry.existing?.size ?? 0);
    return sum;
  }, 0);
}

/** Lo que hace falta y lo que hay, solo si no cabe. Un disco que no dice
 * cuánto le queda no se da por lleno. */
export function shortage(plan: ImportPlan, resolutions: Resolutions): { needed: number; free: number } | null {
  if (plan.freeBytes === null) return null;
  const needed = bytesNeeded(plan, resolutions);
  return needed > plan.freeBytes ? { needed, free: plan.freeBytes } : null;
}
