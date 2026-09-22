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
 * H.264 y se reproduce esa. El trabajo lo hace `media/transcode.rs`; esto
 * solo lo pide y escucha.
 *
 * # Por qué se suscribe a UN trabajo y no a un evento
 *
 * Igual que el escaneo: los eventos de Tauri son globales, así que
 * `playable:progress` llega a todos los oyentes. Pasar de un vídeo a otro
 * antes de que termine el primero es un gesto de un segundo, y sin filtrar
 * por `jobId` la barra del segundo se movería con el avance del primero.
 */

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import { toCvError } from "./errors";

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

/**
 * Escucha los tres eventos de un trabajo y devuelve **un** `unlisten` que
 * cierra los tres. Olvidarse de uno es la fuga clásica de esta API.
 */
export async function subscribeToPlayable(
  jobId: string,
  handlers: PlayableHandlers,
): Promise<UnlistenFn> {
  const mine = <T extends { jobId: string }>(handle: (payload: T) => void) => {
    return (event: { payload: T }) => {
      if (event.payload.jobId !== jobId) return;
      handle(event.payload);
    };
  };

  const unlisten = await Promise.all([
    listen<{ jobId: string; fraction: number }>(
      "playable:progress",
      mine((payload) => handlers.onProgress(payload.fraction)),
    ),
    listen<{ jobId: string; path: string }>(
      "playable:ready",
      mine((payload) => handlers.onReady(payload.path)),
    ),
    listen<{ jobId: string; code: string; detail: string | null }>(
      "playable:error",
      mine((payload) => handlers.onError(payload.detail ?? null)),
    ),
  ]);

  return () => unlisten.forEach((off) => off());
}
