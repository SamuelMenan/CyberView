/* La fachada del escaneo.
 *
 * Regla de CLAUDE.md: `services/` es la única capa que llama a
 * `invoke()`. Un componente que importe `@tauri-apps/api` es un bug.
 *
 * # Por qué se suscribe a un escaneo y no a un evento
 *
 * Los eventos de Tauri son globales: `scan:batch` llega a todos los
 * oyentes, vengan del escaneo que vengan. Si la UI se suscribiera evento
 * a evento, un segundo escaneo arrancado antes de que el primero termine
 * —cambiar de carpeta a media carga, que es lo normal— mezclaría los
 * archivos de los dos en la misma cuadrícula.
 *
 * Por eso lo que se exporta es `subscribeToScan(scanId, …)`: filtra por
 * `scanId` y devuelve **un** `unlisten` que cierra los cinco. Olvidarse
 * de uno es la fuga clásica de esta clase de API.
 */

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { SupportedFormats } from "../types/media";
import {
  SCAN_EVENTS,
  type ScanBatch,
  type ScanError,
  type ScanFinished,
  type ScanProgress,
  type ScanStarted,
} from "../types/ipc";
import { toCvError } from "./errors";

export interface ScanHandlers {
  onStarted?: (event: ScanStarted) => void;
  onBatch?: (event: ScanBatch) => void;
  onProgress?: (event: ScanProgress) => void;
  onFinished?: (event: ScanFinished) => void;
  onError?: (event: ScanError) => void;
}

/**
 * Arranca un escaneo y devuelve su identificador.
 *
 * No devuelve los archivos: llegan por `scan:batch`. Rechaza con un
 * `CvErrorPayload` si la carpeta no existe o no es una carpeta, que Rust
 * comprueba antes de lanzar el hilo.
 */
export async function scanFolder(path: string): Promise<string> {
  try {
    return await invoke<string>("scan_folder", { path });
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

/**
 * Pide que un escaneo pare. `false` significa que ya no estaba vivo, lo
 * cual no es un fallo: terminó solo o ya se había cancelado.
 */
export async function cancelScan(scanId: string): Promise<boolean> {
  try {
    return await invoke<boolean>("cancel_scan", { scanId });
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

/** La lista de extensiones soportadas. La única fuente es Rust. */
export async function getSupportedFormats(): Promise<SupportedFormats> {
  try {
    return await invoke<SupportedFormats>("get_supported_formats");
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

/**
 * Escucha los cinco eventos de **un** escaneo.
 *
 * Devuelve un solo `unlisten` que los cierra todos. Hay que llamarlo
 * aunque el escaneo haya terminado: `scan:finished` no da de baja a los
 * oyentes.
 *
 * Se suscribe antes de que exista el `scanId` en los casos en que el
 * llamante quiera no perderse nada, así que acepta el id por separado y
 * no lo deduce.
 */
export async function subscribeToScan(
  scanId: string,
  handlers: ScanHandlers,
): Promise<UnlistenFn> {
  /* `mine` es lo que evita que dos escaneos simultáneos se mezclen. Un
   * payload de otro escaneo se descarta en silencio: no es un error, es
   * correo para otro. */
  const mine =
    <T extends { scanId: string }>(handler?: (event: T) => void) =>
    (payload: T) => {
      if (payload.scanId !== scanId) return;
      handler?.(payload);
    };

  const unlisteners = await Promise.all([
    listen<ScanStarted>(SCAN_EVENTS.started, (e) => mine(handlers.onStarted)(e.payload)),
    listen<ScanBatch>(SCAN_EVENTS.batch, (e) => mine(handlers.onBatch)(e.payload)),
    listen<ScanProgress>(SCAN_EVENTS.progress, (e) => mine(handlers.onProgress)(e.payload)),
    listen<ScanFinished>(SCAN_EVENTS.finished, (e) => mine(handlers.onFinished)(e.payload)),
    listen<ScanError>(SCAN_EVENTS.error, (e) => mine(handlers.onError)(e.payload)),
  ]);

  return () => {
    for (const unlisten of unlisteners) unlisten();
  };
}
