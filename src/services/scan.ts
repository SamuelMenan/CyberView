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
 * `scanId` y devuelve **un** `unlisten` que cierra los seis. Olvidarse
 * de uno es la fuga clásica de esta clase de API.
 */

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { SupportedFormats } from "../types/media";
import {
  SCAN_EVENTS,
  type ScanBatch,
  type ScanCamera,
  type ScanError,
  type ScanFinished,
  type ScanProgress,
  type ScanStarted,
} from "../types/ipc";
import { toCvError } from "./errors";
import { listenAll } from "./events";

export interface ScanHandlers {
  onStarted?: (event: ScanStarted) => void;
  onBatch?: (event: ScanBatch) => void;
  onProgress?: (event: ScanProgress) => void;
  onFinished?: (event: ScanFinished) => void;
  onCamera?: (event: ScanCamera) => void;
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

export interface ScanSubscription {
  /** Fija a qué escaneo pertenece esta suscripción y entrega lo guardado. */
  attach: (scanId: string) => void;
  /** Cierra los seis oyentes. */
  unlisten: UnlistenFn;
}

/**
 * Escucha los seis eventos y **luego** decide de qué escaneo son.
 *
 * # Por qué no recibe el `scanId`
 *
 * Porque todavía no existe. `scan_folder` lanza el recorrido y después
 * devuelve el id, así que entre una cosa y otra ya se están emitiendo
 * eventos. Suscribirse al recibir el id es llegar tarde: con una carpeta
 * de tres archivos el escaneo termina antes de que los seis `listen()`
 * completen su ida y vuelta, `scan:finished` se emite al vacío y la
 * pantalla se queda en SCANNING para siempre.
 *
 * Así que el orden se invierte: primero se escucha, después se arranca.
 * Lo que llegue antes de saber el id se guarda, y `attach(scanId)` lo
 * entrega de golpe y en orden.
 *
 * Solo se retiene lo del escaneo al que uno acaba atado; lo de cualquier
 * otro se descarta al adjuntar, así que el buffer no puede crecer con
 * correo ajeno.
 */
export function subscribeToScan(handlers: ScanHandlers): Promise<ScanSubscription> {
  let scanId: string | null = null;
  let pending: Array<() => void> = [];

  /* Mientras no haya id, se encola. Cuando lo hay, se filtra. Un payload
   * de otro escaneo se descarta en silencio: no es un error, es correo
   * para otro. */
  const route =
    <T extends { scanId: string }>(handler?: (event: T) => void) =>
    (payload: T) => {
      if (scanId === null) {
        pending.push(() => {
          if (payload.scanId === scanId) handler?.(payload);
        });
        return;
      }
      if (payload.scanId !== scanId) return;
      handler?.(payload);
    };

  return listenAll([
    listen<ScanStarted>(SCAN_EVENTS.started, (e) => route(handlers.onStarted)(e.payload)),
    listen<ScanBatch>(SCAN_EVENTS.batch, (e) => route(handlers.onBatch)(e.payload)),
    listen<ScanProgress>(SCAN_EVENTS.progress, (e) => route(handlers.onProgress)(e.payload)),
    listen<ScanFinished>(SCAN_EVENTS.finished, (e) => route(handlers.onFinished)(e.payload)),
    listen<ScanCamera>(SCAN_EVENTS.camera, (e) => route(handlers.onCamera)(e.payload)),
    listen<ScanError>(SCAN_EVENTS.error, (e) => route(handlers.onError)(e.payload)),
  ]).then((unlisteners) => ({
    attach: (id: string) => {
      scanId = id;
      const queued = pending;
      pending = [];
      for (const deliver of queued) deliver();
    },
    unlisten: () => {
      for (const unlisten of unlisteners) unlisten();
    },
  }));
}
