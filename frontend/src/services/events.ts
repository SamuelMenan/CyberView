/* La única puerta por la que entran los avisos de Rust. */

import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { EventHandlers, EventPayloads } from "../types/events";
import { toCvError } from "./errors";

/** Escucha varios avisos a la vez y devuelve cómo soltarlos todos. Si uno
 * falla no deja a los demás a medias. */
export async function subscribe(handlers: EventHandlers): Promise<UnlistenFn> {
  const names = Object.keys(handlers) as (keyof EventPayloads)[];
  const results = await Promise.allSettled(names.map((name) =>
    listen(name, ({ payload }) => (handlers[name] as ((payload: unknown) => void) | undefined)?.(payload))));

  const off = () => {
    for (const result of results) if (result.status === "fulfilled") result.value();
  };
  const failure = results.find((result) => result.status === "rejected");
  if (failure) {
    off();
    throw toCvError(failure.reason);
  }
  return off;
}

export interface JobSubscription {
  /** Dice de qué trabajo es esta suscripción y entrega lo que ya llegó. */
  attach: (id: string) => void;
  unlisten: UnlistenFn;
}

/**
 * Lo mismo, para UN trabajo: los avisos son globales y puede haber dos
 * trabajos vivos a la vez.
 *
 * Se escucha antes de arrancar y se dice después cuál es. Al revés se
 * llega tarde: Rust empieza a avisar antes de devolver el identificador, y
 * un escaneo de tres archivos termina antes de que dé tiempo a escuchar.
 * Lo que llega entre medias se guarda y se entrega en orden.
 */
export async function subscribeToJob(
  idField: "scanId" | "planId" | "jobId" | "requestId",
  handlers: EventHandlers,
): Promise<JobSubscription> {
  let mine: string | null = null;
  let waiting: (() => void)[] = [];

  const only = (handler: ((payload: never) => void) | undefined) => (payload: object) => {
    const deliver = () => {
      if ((payload as Record<string, unknown>)[idField] === mine) handler?.(payload as never);
    };
    if (mine === null) waiting.push(deliver);
    else deliver();
  };
  const filtered = Object.fromEntries(
    Object.entries(handlers).map(([name, handler]) => [name, only(handler as (payload: never) => void)]));

  const unlisten = await subscribe(filtered);
  return {
    unlisten,
    attach: (id) => {
      mine = id;
      const queued = waiting;
      waiting = [];
      for (const deliver of queued) deliver();
    },
  };
}
