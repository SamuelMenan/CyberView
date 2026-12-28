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
import { listenAll } from "./events";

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

/** Lo que devuelve suscribirse: se ata al trabajo cuando se sabe cuál es. */
export interface PlayableSubscription {
  /** Ata la suscripción a un trabajo y entrega lo que llegó antes. */
  attach: (jobId: string) => void;
  unlisten: UnlistenFn;
}

/**
 * Escucha los tres eventos y **luego** decide de qué trabajo son.
 *
 * # Por qué no recibe el `jobId`
 *
 * Porque todavía no existe, y esperar a tenerlo es llegar tarde.
 * `prepare_playable` arranca la conversión **antes** de devolver el id, y
 * los tres `listen()` son tres idas y vueltas por IPC. Con la galería
 * generando miniaturas —que es justo cuando alguien abre un vídeo— esas
 * idas y vueltas pueden tardar más que la conversión entera: un vídeo de
 * 6 MB se convierte en poco más de un segundo. Entonces `playable:ready`
 * se emite al vacío y el visor **se queda en PREPARING PICTURE 0 % para
 * siempre**, ni un aviso de progreso.
 *
 * Es el mismo fallo que `services/scan.ts` ya tenía documentado y
 * evitado, con la misma forma y la misma solución: primero se escucha,
 * después se arranca, y lo que llegue mientras tanto se guarda hasta que
 * `attach(jobId)` diga a quién pertenecía.
 */
export function subscribeToPlayable(handlers: PlayableHandlers): Promise<PlayableSubscription> {
  let jobId: string | null = null;
  let pending: Array<() => void> = [];

  /* Mientras no haya id, se encola. Cuando lo hay, se filtra. Lo de otro
   * trabajo se descarta en silencio: no es un error, es correo ajeno. */
  const route =
    <T extends { jobId: string }>(handler: (payload: T) => void) =>
    (payload: T) => {
      if (jobId === null) {
        pending.push(() => {
          if (payload.jobId === jobId) handler(payload);
        });
        return;
      }
      if (payload.jobId !== jobId) return;
      handler(payload);
    };

  return listenAll([
    listen<{ jobId: string; fraction: number }>("playable:progress", (e) =>
      route<{ jobId: string; fraction: number }>((p) => handlers.onProgress(p.fraction))(e.payload),
    ),
    listen<{ jobId: string; path: string }>("playable:ready", (e) =>
      route<{ jobId: string; path: string }>((p) => handlers.onReady(p.path))(e.payload),
    ),
    listen<{ jobId: string; code: string; detail: string | null }>("playable:error", (e) =>
      route<{ jobId: string; code: string; detail: string | null }>((p) =>
        handlers.onError(p.detail ?? null),
      )(e.payload),
    ),
  ]).then((unlisteners) => ({
    attach: (id: string) => {
      jobId = id;
      const queued = pending;
      pending = [];
      for (const deliver of queued) deliver();
    },
    unlisten: () => {
      for (const off of unlisteners) off();
    },
  }));
}
