/* Los atajos, una sola vez: los usa el teclado, los enseñan los menús y los
 * lista la pantalla de ayuda. Los de reproducción son los de WMP 9. */

import type { CommandId } from "../types/menu";

export const SHORTCUTS: Partial<Record<CommandId, string>> = {
  open: "Ctrl+O",
  import: "Ctrl+I",
  undo: "Ctrl+Z",
  copy: "Ctrl+C",
  copyPath: "Ctrl+Shift+C",
  selectAll: "Ctrl+A",
  invert: "Ctrl+Shift+A",
  find: "Ctrl+F",
  rescan: "F5",
  compare: "Ctrl+D",
  turnLeft: "Ctrl+,",
  turnRight: "Ctrl+.",
  playPause: "Ctrl+P",
  stop: "Ctrl+S",
  slow: "Ctrl+Shift+S",
  normal: "Ctrl+Shift+N",
  fast: "Ctrl+Shift+F",
  frameBack: ",",
  frameForward: ".",
  shuffle: "Ctrl+H",
  repeat: "Ctrl+T",
  snapshot: "Ctrl+G",
  mute: "F8",
  volumeDown: "F9",
  volumeUp: "F10",
  shortcuts: "F1",
  rate0: "Ctrl+0",
  rate1: "Ctrl+1",
  rate2: "Ctrl+2",
  rate3: "Ctrl+3",
  rate4: "Ctrl+4",
  rate5: "Ctrl+5",
};

const BY_KEYS = new Map(Object.entries(SHORTCUTS).map(([id, keys]) => [keys, id as CommandId]));

type Pressed = Pick<KeyboardEvent, "key" | "ctrlKey" | "shiftKey" | "altKey" | "metaKey">;

export function commandFor({ key, ctrlKey, shiftKey, altKey, metaKey }: Pressed): CommandId | undefined {
  if (altKey || metaKey) return undefined;
  const name = key.length === 1 ? key.toUpperCase() : key;
  return BY_KEYS.get(`${ctrlKey ? "Ctrl+" : ""}${shiftKey ? "Shift+" : ""}${name}`);
}
