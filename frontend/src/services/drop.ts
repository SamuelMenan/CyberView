import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import type { UnlistenFn } from "@tauri-apps/api/event";

import { toCvError } from "./errors";

export type DropEventHandler = Parameters<
  ReturnType<typeof getCurrentWebview>["onDragDropEvent"]
>[0];

/** Lo que tarda en llegar el aviso de haber soltado sobre uno mismo. */
const SETTLE_MS = 300;
let dragging = 0;

/** Lo que se suelta sobre la ventana, venga de fuera. `async` a propósito: sin
 * Tauri, `getCurrentWebview()` lanza en el acto, y así es un rechazo más. */
export async function subscribeToDropEvents(handler: DropEventHandler): Promise<UnlistenFn> {
  return getCurrentWebview().onDragDropEvent((event) => { if (dragging === 0) handler(event); });
}

/** Lleva los archivos con el ratón hasta otro programa. Siempre copia. */
export async function dragFiles(paths: string[]): Promise<void> {
  dragging += 1;
  try {
    await invoke<void>("drag_files", { paths });
  } catch (rejection) {
    throw toCvError(rejection);
  } finally {
    setTimeout(() => { dragging -= 1; }, SETTLE_MS);
  }
}
