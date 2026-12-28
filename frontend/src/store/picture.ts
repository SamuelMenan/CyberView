import { create } from "zustand";

import { NEUTRAL, type Picture } from "../utils/picture";

/** Dura lo que dura la sesión: abrir mañana con todo más claro y no saber
 * por qué sería peor que volver a ponerlo. */
export const usePicture = create<{ picture: Picture; change: (patch: Partial<Picture>) => void; reset: () => void }>((set) => ({
  picture: NEUTRAL,
  change: (patch) => set((s) => ({ picture: { ...s.picture, ...patch } })),
  reset: () => set({ picture: NEUTRAL }),
}));
