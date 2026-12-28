/* Qué vista está activa.
 *
 * CLAUDE.md: no hay router. La vista sale de aquí, y `App.tsx` solo la
 * elige. Un router traería rutas, historial y URLs a una aplicación de
 * escritorio sin navegador — y en seis meses alguien metería
 * react-router "ya que estamos".
 */

import { create } from "zustand";

import { useWindow } from "./window";

/** `PLAN.md` §3 las llama `views/`, no `pages/`, por esa misma razón. */
export type View =
  | "home"
  | "library"
  | "import"
  | "settings"
  | "viewer"
  | "cache"
  | "diagnostics";

/* Qué enseña la biblioteca. Vive aquí y no en `library.ts` porque es una
 * preferencia de pantalla: cambiar de filtro no toca los archivos
 * escaneados, y guardarlo con ellos haría que un re-escaneo lo
 * reiniciara sin motivo. */
export type MediaFilter = "all" | "image" | "video";

/* El tamaño de miniatura NO está aquí: se ha mudado a `store/settings.ts`
 * porque es una preferencia que se recuerda, no estado de pantalla. La
 * búsqueda sí se queda: dura lo que dura la sesión y guardarla haría que
 * el programa abriera filtrado sin que nadie se lo pidiera. */
interface UiState {
  libraryScroll: { key: string; offset: number; selectedId: string | null; columns: number } | null;
  view: View;
  filter: MediaFilter;
  /** Lo tecleado en la búsqueda, en crudo: filtrar es cosa de la vista. */
  search: string;
  statusVisible: boolean;
  filmstripVisible: boolean;
  cardInfoVisible: boolean;
  setView: (view: View) => void;
  setFilter: (filter: MediaFilter) => void;
  setSearch: (search: string) => void;
  setStatusVisible: (visible: boolean) => void;
  setFilmstripVisible: (visible: boolean) => void;
  setCardInfoVisible: (visible: boolean) => void;
}

export const useUi = create<UiState>((set) => ({
  libraryScroll: null,
  view: "home",
  filter: "all",
  search: "",
  statusVisible: false,
  filmstripVisible: false,
  cardInfoVisible: true,
  /* Salir del visor sale de pantalla completa. Quedarse a pantalla
   * completa sobre la biblioteca sería una ventana sin bordes, sin barra
   * de tareas y sin nada que la explicara. */
  setView: (view) => {
    if (view !== "viewer") useWindow.getState().setFullscreen(false);
    set({ view, ...(view !== "viewer" ? { statusVisible: false, filmstripVisible: false } : {}) });
  },
  /* Elegir un filtro lleva a la biblioteca: pulsar PHOTOS desde la
   * pantalla de origen y no ir a ninguna parte sería desconcertante. */
  setFilter: (filter) => set({ filter, view: "library" }),
  setSearch: (search) => set({ search }),
  setStatusVisible: (visible) => set({ statusVisible: visible, ...(visible ? { filmstripVisible: false } : {}) }),
  setFilmstripVisible: (visible) => set({ filmstripVisible: visible, ...(visible ? { statusVisible: false } : {}) }),
  setCardInfoVisible: (visible) => set({ cardInfoVisible: visible }),

}));
