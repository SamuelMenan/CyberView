/* La fachada de la copia reproducible.
 *
 * Regla de `CLAUDE.md`: `services/` es la única capa que llama a
 * `invoke()`. Un componente que importe `@tauri-apps/api` es un bug.
 *
 * # Qué es esto
 *
 * Hay vídeos que WebView2 abre, reproduce y no enseña: entiende el
 * contenedor y el audio y no sabe decodificar la imagen. Windows sí sabe
 * —lo demuestra que exista su miniatura— así que se le pide una copia en
 * H.264 y se reproduce esa. El trabajo lo hace `media/transcode/`; esto
 * solo lo pide y escucha.
 */

import { invoke } from "@tauri-apps/api/core";

import { toCvError } from "./errors";
import { subscribeToJob, type JobSubscription } from "./events";

export interface PlayableJob {
  jobId: string;
  /** La ruta de la copia si ya estaba hecha. Entonces no hay trabajo. */
  path: string | null;
}

export interface PlayableHandlers {
  onProgress: (fraction: number) => void;
  onReady: (path: string) => void;
  /** `detail` trae el paso y el HRESULT, y solo en desarrollo. */
  onError: (detail: string | null) => void;
}

/**
 * Pide la copia reproducible de un vídeo.
 *
 * Si ya está en caché responde con su ruta y no arranca nada — que es lo
 * que hace que abrir el mismo vídeo por segunda vez sea instantáneo.
 */
export async function preparePlayable(path: string): Promise<PlayableJob> {
  try {
    return await invoke<PlayableJob>("prepare_playable", { path });
  } catch (error) {
    throw toCvError(error);
  }
}

/**
 * Para una conversión en curso.
 *
 * No lanza: se llama al salir del visor, y ahí un fallo no tiene a quién
 * contárselo ni qué arreglar.
 */
export async function cancelPlayable(jobId: string): Promise<void> {
  try {
    await invoke("cancel_playable", { jobId });
  } catch {
    /* Ya no estaba viva, que es exactamente lo que se pedía. */
  }
}

/** Escucha una conversión. Se llama ANTES de pedirla; ver `subscribeToJob`. */
export function subscribeToPlayable(handlers: PlayableHandlers): Promise<JobSubscription> {
  return subscribeToJob("jobId", {
    "playable:progress": ({ fraction }) => handlers.onProgress(fraction),
    "playable:ready": ({ path }) => handlers.onReady(path),
    "playable:error": ({ detail }) => handlers.onError(detail),
  });
}
