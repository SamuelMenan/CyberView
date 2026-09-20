/* Qué está seleccionado.
 *
 * Fuera de `library.ts` a propósito: la biblioteca sobrevive a la
 * selección —cambiar de foto no recarga nada— y mezclarlas haría que
 * cada clic invalidara suscriptores que solo miran la lista de archivos.
 *
 * Guarda el `id` y no el objeto. El id es estable entre escaneos
 * (blake3 de la ruta), así que re-escanear la misma carpeta conserva la
 * selección en vez de vaciarla.
 */

import { create } from "zustand";

interface SelectionState {
  selectedId: string | null;
  select: (id: string | null) => void;
}

export const useSelection = create<SelectionState>((set) => ({
  selectedId: null,
  select: (selectedId) => set({ selectedId }),
}));
