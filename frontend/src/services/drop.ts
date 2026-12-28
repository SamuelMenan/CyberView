import { getCurrentWebview } from "@tauri-apps/api/webview";
import type { UnlistenFn } from "@tauri-apps/api/event";

export type DropEventHandler = Parameters<
  ReturnType<typeof getCurrentWebview>["onDragDropEvent"]
>[0];

/** Lo que se suelta sobre la ventana. `async` a propósito: sin Tauri,
 * `getCurrentWebview()` lanza en el acto, y así es un rechazo más. */
export async function subscribeToDropEvents(handler: DropEventHandler): Promise<UnlistenFn> {
  return getCurrentWebview().onDragDropEvent(handler);
}
