/* Qué está seleccionado.
 *
 * Fuera de `library.ts` a propósito: la biblioteca sobrevive a la
 * selección, y mezclarlas haría que cada clic invalidara suscriptores que
 * solo miran la lista de archivos.
 *
 * Hay siempre un archivo delante, `selectedId`: el que se ve en el panel y
 * desde el que cuentan las flechas. Con varios elegidos, `chosen` los lleva
 * todos; con uno solo está vacío, y nadie tiene que mirar dos sitios.
 *
 * Guarda el `id` y no el objeto: es estable entre escaneos (blake3 de la
 * ruta), así que re-escanear la misma carpeta conserva la selección. */

import { create } from "zustand";

interface SelectionState {
  selectedId: string | null;
  chosen: ReadonlySet<string>;
  /** Desde dónde se estira con Mayúsculas. */
  anchorId: string | null;
  select: (id: string | null) => void;
  /** Ctrl+clic: lo añade o lo quita. */
  toggle: (id: string) => void;
  /** Mayús+clic: `ids` es el tramo entero e `id` su extremo. */
  extend: (ids: string[], id: string) => void;
  /** Exactamente estos, sin mover el que está delante si es uno de ellos. */
  choose: (ids: string[]) => void;
}

const NONE: ReadonlySet<string> = new Set();
/** Uno solo no es una selección múltiple. */
const several = (ids: Iterable<string>): ReadonlySet<string> => {
  const set = new Set(ids);
  return set.size > 1 ? set : NONE;
};

export const useSelection = create<SelectionState>((set, get) => ({
  selectedId: null,
  chosen: NONE,
  anchorId: null,

  select: (selectedId) => set({ selectedId, anchorId: selectedId, chosen: NONE }),

  toggle: (id) => {
    const { chosen, selectedId } = get();
    const next = new Set(chosen.size > 0 ? chosen : selectedId === null ? [] : [selectedId]);
    if (!next.delete(id)) next.add(id);
    const front = next.has(id) ? id : [...next].pop() ?? id;
    set({ chosen: several(next), selectedId: front, anchorId: front });
  },

  extend: (ids, id) => set({ chosen: several(ids), selectedId: id }),

  choose: (ids) => {
    const { selectedId } = get();
    const front = selectedId !== null && ids.includes(selectedId) ? selectedId : ids[0] ?? null;
    set({ chosen: several(ids), selectedId: front, anchorId: front });
  },
}));
