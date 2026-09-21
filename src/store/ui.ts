/* Qué vista está activa.
 *
 * CLAUDE.md: no hay router. La vista sale de aquí, y `App.tsx` solo la
 * elige. Un router traería rutas, historial y URLs a una aplicación de
 * escritorio sin navegador — y en seis meses alguien metería
 * react-router "ya que estamos".
 */

import { create } from "zustand";

/* Importación SOLO de tipo, y es deliberado: `services/thumbs.ts` tira de
 * `dev/fixture.ts` para servir miniaturas en demo, y el fixture siembra
 * este mismo store. Traerse el valor `THUMB_STEPS` cerraba el ciclo
 * ui → thumbs → fixture → ui y zustand petaba al inicializar con
 * "Cannot access 'THUMB_STEPS' before initialization" — pantalla en
 * blanco, y tsc tan contento, porque un ciclo de módulos no es un error
 * de tipos. Un `import type` se borra al compilar y no deja arista. */
import type { ThumbStep } from "../services/thumbs";

/** `PLAN.md` §3 las llama `views/`, no `pages/`, por esa misma razón. */
export type View = "home" | "library" | "import";

/* Qué enseña la biblioteca. Vive aquí y no en `library.ts` porque es una
 * preferencia de pantalla: cambiar de filtro no toca los archivos
 * escaneados, y guardarlo con ellos haría que un re-escaneo lo
 * reiniciara sin motivo. */
export type MediaFilter = "all" | "image" | "video";

/* El paso de miniatura NO se declara aquí: ya existe en
 * `services/thumbs.ts`, que es quien lo convierte en píxeles. Una segunda
 * lista de los tres tamaños sería la misma clase de bug que una segunda
 * lista de extensiones en TypeScript (CLAUDE.md). Se reexporta para que
 * los componentes de pantalla no tengan que bajar a `services/`. */
export type { ThumbStep };

interface UiState {
  view: View;
  filter: MediaFilter;
  /** Tamaño de celda de la galería, en unidades de diseño. */
  thumbStep: ThumbStep;
  /** Lo tecleado en la búsqueda, en crudo: filtrar es cosa de la vista. */
  search: string;
  setView: (view: View) => void;
  setFilter: (filter: MediaFilter) => void;
  setThumbStep: (thumbStep: ThumbStep) => void;
  setSearch: (search: string) => void;
}

export const useUi = create<UiState>((set) => ({
  view: "home",
  filter: "all",
  /* El paso pequeño, que es el que se parece a la referencia: ahí una
   * miniatura ocupa unas 110du y caben seis o siete por fila. Con el
   * grande caben dos. El razonamiento largo está en `LibraryView.tsx`.
   *
   * Literal y no `THUMB_STEPS[0]` por el ciclo de arriba. No queda suelto:
   * `ThumbStep` es `128 | 192 | 256`, así que cualquier otro número no
   * compila. */
  thumbStep: 128,
  search: "",
  setView: (view) => set({ view }),
  /* Elegir un filtro lleva a la biblioteca: pulsar PHOTOS desde la
   * pantalla de origen y no ir a ninguna parte sería desconcertante. */
  setFilter: (filter) => set({ filter, view: "library" }),
  setThumbStep: (thumbStep) => set({ thumbStep }),
  setSearch: (search) => set({ search }),
}));
