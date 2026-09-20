/* La importación, fase 1.
 *
 * Solo `plan_import`, que **no escribe nada**. Ejecutar es otro comando
 * y todavía no existe: el orden es deliberado, para poder ver qué va a
 * pasar antes de que exista el código capaz de hacerlo.
 */

import { invoke } from "@tauri-apps/api/core";

import type { ImportPlan } from "../types/import";
import { toCvError } from "./errors";

/** `Pictures/CyberView`. Es una sugerencia; el usuario elige. */
export async function defaultDestination(): Promise<string> {
  try {
    return await invoke<string>("default_destination");
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

export async function planImport(
  sources: string[],
  destination: string,
): Promise<ImportPlan> {
  try {
    return await invoke<ImportPlan>("plan_import", { sources, destination, template: null });
  } catch (rejection) {
    throw toCvError(rejection);
  }
}
