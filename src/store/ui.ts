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

/* Qué enseña la biblioteca. Vive aquí y no en `library.ts` porque es una
 * preferencia de pantalla: cambiar de filtro no toca los archivos
 * escaneados, y guardarlo con ellos haría que un re-escaneo lo
 * reiniciara sin motivo. */
export type MediaFilter = "all" | "image" | "video";

interface UiState {
  view: View;
  filter: MediaFilter;
  setView: (view: View) => void;
  setFilter: (filter: MediaFilter) => void;
}

export const useUi = create<UiState>((set) => ({
  view: "home",
  filter: "all",
  setView: (view) => set({ view }),
  /* Elegir un filtro lleva a la biblioteca: pulsar PHOTOS desde la
   * pantalla de origen y no ir a ninguna parte sería desconcertante. */
  setFilter: (filter) => set({ filter, view: "library" }),
}));
