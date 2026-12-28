/* La importación.
 *
 * `planImport` no escribe nada; `executeImport` sí, y por eso recibe un
 * **id de plan y unas resoluciones**, nunca rutas. Qué se copia y adónde
 * se decidió en Rust y ahí se quedó: desde aquí lo único elegible es qué
 * hacer con cada conflicto.
 */

import { invoke } from "@tauri-apps/api/core";
import type { UnlistenFn } from "@tauri-apps/api/event";

import type { ImportPlan, Verification } from "../types/import";
import type {
  ImportError,
  ImportFile,
  ImportFinished,
  ImportPlanning,
  ImportProgress,
  Resolution,
} from "../types/importRun";
import { toCvError } from "./errors";
import type { Layout } from "./settings";
import { subscribeToJob } from "./events";

/**
 * El nivel 3 de duplicados: mira el contenido, no el reloj.
 *
 * `PLAN.md` §11. Solo para los conflictos que el nivel 2 no pudo cerrar
 * —mismo tamaño, distinto mtime— y solo cuando el usuario lo pide, porque
 * verificar treinta vídeos puede ser un minuto de lectura.
 *
 * Una entrada que no se pudo leer no vuelve en la lista. No es un fallo
 * de la operación: la tarjeta pudo retirarse entre el plan y ahora, y las
 * demás sí tienen respuesta.
 */
export async function verifyEntries(
  planId: string,
  ids: string[],
): Promise<Verification[]> {
  try {
    return await invoke<Verification[]>("verify_entries", { planId, ids });
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

/** `Pictures/CyberView`. Es una sugerencia; el usuario elige. */
export async function defaultDestination(): Promise<string> {
  try {
    return await invoke<string>("default_destination");
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

/** Prepara el plan. No escribe nada. `requestId` lo pone quien pide, para
 * poder contar cómo va y cancelarlo. */
export async function planImport(
  requestId: string,
  sources: string[],
  destination: string,
  onProgress: (event: ImportPlanning) => void,
  template: Layout | null = null,
): Promise<ImportPlan> {
  const job = await subscribeToJob("requestId", { "import:planning": onProgress });
  job.attach(requestId);
  try {
    return await invoke<ImportPlan>("plan_import", { requestId, sources, destination, template });
  } catch (rejection) {
    throw toCvError(rejection);
  } finally {
    job.unlisten();
  }
}

export async function cancelPlan(requestId: string): Promise<boolean> {
  try {
    return await invoke<boolean>("cancel_plan", { requestId });
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

export interface ImportHandlers {
  onFile?: (event: ImportFile) => void;
  onProgress?: (event: ImportProgress) => void;
  onError?: (event: ImportError) => void;
  onFinished?: (event: ImportFinished) => void;
}

/**
 * Arranca la copia. Devuelve el id del plan en marcha.
 *
 * `resolutions` solo se consulta para los conflictos y los duplicados.
 * Lo que Rust marcó como nuevo se copia igual, y lo que no aparezca en
 * el mapa **se salta** — nunca se sobrescribe por omisión.
 */
export async function executeImport(
  planId: string,
  resolutions: Record<string, Resolution>,
  verify: boolean,
): Promise<string> {
  try {
    return await invoke<string>("execute_import", { planId, resolutions, verify });
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

export async function cancelImport(planId: string): Promise<boolean> {
  try {
    return await invoke<boolean>("cancel_import", { planId });
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

/** Escucha una copia. El identificador ya se conoce: es el del plan. */
export async function subscribeToImport(planId: string, handlers: ImportHandlers): Promise<UnlistenFn> {
  const job = await subscribeToJob("planId", {
    "import:file": handlers.onFile,
    "import:progress": handlers.onProgress,
    "import:error": handlers.onError,
    "import:finished": handlers.onFinished,
  });
  job.attach(planId);
  return job.unlisten;
}
