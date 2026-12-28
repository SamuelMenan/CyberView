/* Qué vista está activa.
 *
 * AGENTS.md: no hay router. La vista sale de aquí, y `App.tsx` solo la
 * elige. Un router traería rutas, historial y URLs a una aplicación de
 * escritorio sin navegador — y en seis meses alguien metería
 * react-router "ya que estamos".
 */

import { create } from "zustand";

import { useWindow } from "./window";

export type View =
  | "welcome"
  | "home"
  | "library"
  | "import"
  | "settings"
  | "viewer"
  | "cache"
  | "diagnostics"
  | "about"
  | "compare"
  | "summary"
  | "shortcuts";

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
  /** La ventana pequeña tiene abierta su búsqueda. */
  finding: boolean;
  /** Solo las que tengan al menos estas estrellas; 0 son todas. */
  minRating: number;
  /** Solo lo que aún no se ha copiado al PC. */
  onlyNew: boolean;
  /** Los dos que se comparan. */
  pair: readonly [string, string] | null;
  /** Qué se importa: todo, o lo elegido. */
  importChosen: boolean;
  pictureVisible: boolean;
  statusVisible: boolean;
  filmstripVisible: boolean;
  cardInfoVisible: boolean;
  setView: (view: View) => void;
  setFilter: (filter: MediaFilter) => void;
  setSearch: (search: string) => void;
  setMinRating: (minRating: number) => void;
  setOnlyNew: (onlyNew: boolean) => void;
  clearFilters: () => void;
  /** Abre la búsqueda de la ventana pequeña; `false`, la cierra. */
  setFinding: (finding: boolean) => void;
  compare: (left: string, right: string) => void;
  importOnlyChosen: () => void;
  setPictureVisible: (visible: boolean) => void;
  setStatusVisible: (visible: boolean) => void;
  setFilmstripVisible: (visible: boolean) => void;
  setCardInfoVisible: (visible: boolean) => void;
}

export const useUi = create<UiState>((set, get) => ({
  libraryScroll: null,
  view: "home",
  filter: "all",
  search: "",
  finding: false,
  minRating: 0,
  onlyNew: false,
  pair: null,
  importChosen: false,
  pictureVisible: false,
  statusVisible: false,
  filmstripVisible: false,
  cardInfoVisible: true,
  /* Salir del visor sale de pantalla completa. Quedarse a pantalla
   * completa sobre la biblioteca sería una ventana sin bordes, sin barra
   * de tareas y sin nada que la explicara. */
  setView: (view) => {
    if (view !== "viewer") useWindow.getState().setFullscreen(false);
    set({ view, importChosen: false, ...(view !== "viewer" ? { statusVisible: false, filmstripVisible: false, pictureVisible: false } : {}) });
  },
  /* Elegir un filtro lleva a la biblioteca: pulsar PHOTOS desde la
   * pantalla de origen y no ir a ninguna parte sería desconcertante. */
  setFilter: (filter) => {
    set({ filter });
    get().setView("library");
  },
  setSearch: (search) => set({ search }),
  setMinRating: (minRating) => { set({ minRating }); get().setView("library"); },
  setOnlyNew: (onlyNew) => { set({ onlyNew }); get().setView("library"); },
  clearFilters: () => set({ minRating: 0, onlyNew: false, search: "", finding: false }),
  setFinding: (finding) => {
    if (finding) get().setView("library");
    set({ finding });
  },
  compare: (left, right) => { get().setView("compare"); set({ pair: [left, right] }); },
  importOnlyChosen: () => { get().setView("import"); set({ importChosen: true }); },
  setPictureVisible: (pictureVisible) => set({ pictureVisible }),
  setStatusVisible: (visible) => set({ statusVisible: visible, ...(visible ? { filmstripVisible: false } : {}) }),
  setFilmstripVisible: (visible) => set({ filmstripVisible: visible, ...(visible ? { statusVisible: false } : {}) }),
  setCardInfoVisible: (visible) => set({ cardInfoVisible: visible }),
}));
