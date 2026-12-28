/* Lo que el aparato confirma un momento en la pantalla, como una cámara:
 * «COPIED», «1.5×». Los errores no van aquí, van en `notice`. */

import { create } from "zustand";

export const useOsd = create<{ text: string | null; stamp: number; say: (text: string) => void; clear: () => void }>((set, get) => ({
  text: null,
  /** Dos avisos iguales seguidos son dos avisos. */
  stamp: 0,
  say: (text) => set({ text, stamp: get().stamp + 1 }),
  clear: () => set({ text: null }),
}));

export const say = (text: string): void => useOsd.getState().say(text);
