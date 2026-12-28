import { getCurrentWebview } from "@tauri-apps/api/webview";
import type { UnlistenFn } from "@tauri-apps/api/event";

export type DropEventHandler = Parameters<
  ReturnType<typeof getCurrentWebview>["onDragDropEvent"]
>[0];

/** Tauri-only boundary for native file-drop events. */
export function subscribeToDropEvents(handler: DropEventHandler): Promise<UnlistenFn> {
  return getCurrentWebview().onDragDropEvent(handler);
}
