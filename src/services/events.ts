import type { UnlistenFn } from "@tauri-apps/api/event";
import { toCvError } from "./errors";

/** Una suscripción compuesta falla sin dejar oyentes parcialmente registrados. */
export async function listenAll(pending: Promise<UnlistenFn>[]): Promise<UnlistenFn[]> {
  const results = await Promise.allSettled(pending);
  const failure = results.find(result => result.status === "rejected");
  const listeners = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
  if (failure?.status === "rejected") {
    for (const off of listeners) off();
    throw toCvError(failure.reason);
  }
  return listeners;
}
