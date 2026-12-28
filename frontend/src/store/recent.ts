import { create } from "zustand";

import { clearRecent, noteRecent, readRecent } from "../services/memory";

export const useRecent = create<{ paths: string[]; note: (path: string) => void; clear: () => void }>((set) => ({
  paths: readRecent(),
  note: (path) => set({ paths: noteRecent(path) }),
  clear: () => { clearRecent(); set({ paths: [] }); },
}));
