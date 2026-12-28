/* El escaneo. No devuelve los archivos: van llegando por avisos. */

import { invoke } from "@tauri-apps/api/core";

import type { SupportedFormats } from "../types/media";
import type {
  ScanBatch,
  ScanCamera,
  ScanDetails,
  ScanError,
  ScanFinished,
  ScanProgress,
  ScanStarted,
} from "../types/ipc";
import { toCvError } from "./errors";
import { subscribeToJob, type JobSubscription } from "./events";

export interface ScanHandlers {
  onStarted?: (event: ScanStarted) => void;
  onBatch?: (event: ScanBatch) => void;
  onProgress?: (event: ScanProgress) => void;
  onFinished?: (event: ScanFinished) => void;
  onCamera?: (event: ScanCamera) => void;
  onDetails?: (event: ScanDetails) => void;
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
 * Escanea lo que se ha soltado sobre la ventana.
 *
 * Acepta carpetas y archivos sueltos mezclados, que es lo que sale de
 * arrastrar una selección del Explorador. Rechaza solo si NINGUNA de las
 * rutas existe; las que falten de una selección que sí existe salen por
 * `scan:error`, como cualquier otra entrada ilegible.
 */
export async function openPaths(paths: string[]): Promise<string> {
  try {
    return await invoke<string>("open_paths", { paths });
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

/** Escucha un escaneo. Se llama ANTES de arrancarlo; ver `subscribeToJob`. */
export function subscribeToScan(handlers: ScanHandlers): Promise<JobSubscription> {
  return subscribeToJob("scanId", {
    "scan:started": handlers.onStarted,
    "scan:batch": handlers.onBatch,
    "scan:progress": handlers.onProgress,
    "scan:finished": handlers.onFinished,
    "scan:camera": handlers.onCamera,
    "scan:details": handlers.onDetails,
    "scan:error": handlers.onError,
  });
}
