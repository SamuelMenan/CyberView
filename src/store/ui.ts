/* Qué vista está activa.
 *
 * CLAUDE.md: no hay router. La vista sale de aquí, y `App.tsx` solo la
 * elige. Un router traería rutas, historial y URLs a una aplicación de
 * escritorio sin navegador — y en seis meses alguien metería
 * react-router "ya que estamos".
 */

import { create } from "zustand";

/** `PLAN.md` §3 las llama `views/`, no `pages/`, por esa misma razón. */
export type View = "home" | "library" | "import";

interface UiState {
  view: View;
  setView: (view: View) => void;
}

export const useUi = create<UiState>((set) => ({
  view: "home",
  setView: (view) => set({ view }),
}));
