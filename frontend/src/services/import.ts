/* La importación.
 *
 * `planImport` no escribe nada; `executeImport` sí, y por eso recibe un
 * **id de plan y unas resoluciones**, nunca rutas. Qué se copia y adónde
 * se decidió en Rust y ahí se quedó: desde aquí lo único elegible es qué
 * hacer con cada conflicto.
 */

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { ImportPlan, Verification } from "../types/import";
import {
  IMPORT_EVENTS,
  type ImportError,
  type ImportFile,
  type ImportFinished,
  type ImportProgress,
  type Resolution,
} from "../types/importRun";
import { toCvError } from "./errors";
import { listenAll } from "./events";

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
): Promise<string> {
  try {
    return await invoke<string>("execute_import", { planId, resolutions });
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

/**
 * Escucha los cuatro eventos de una importación.
 *
 * Mismo patrón que el escaneo, y por el mismo motivo: los eventos de
 * Tauri son globales y hay que filtrar por `planId`. Aquí la carrera no
 * existe —`execute_import` no puede empezar antes de que el llamante
 * tenga el id, porque el id ya lo tenía— así que se suscribe con el id
 * en la mano y sin buffer.
 */
export async function subscribeToImport(
  planId: string,
  handlers: ImportHandlers,
): Promise<UnlistenFn> {
  const mine =
    <T extends { planId: string }>(handler?: (event: T) => void) =>
    (payload: T) => {
      if (payload.planId !== planId) return;
      handler?.(payload);
    };

  const unlisteners = await listenAll([
    listen<ImportFile>(IMPORT_EVENTS.file, (e) => mine(handlers.onFile)(e.payload)),
    listen<ImportProgress>(IMPORT_EVENTS.progress, (e) => mine(handlers.onProgress)(e.payload)),
    listen<ImportError>(IMPORT_EVENTS.error, (e) => mine(handlers.onError)(e.payload)),
    listen<ImportFinished>(IMPORT_EVENTS.finished, (e) => mine(handlers.onFinished)(e.payload)),
  ]);

  return () => {
    for (const unlisten of unlisteners) unlisten();
  };
}
