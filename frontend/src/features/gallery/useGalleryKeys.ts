import { useEffect } from "react";
import { useSelection } from "../../store/selection";
import type { MediaItem } from "../../types/media";

/** Cuántos puestos mueve cada tecla. */
function deltaOf(key: string, columns: number): number | null {
  switch (key) {
    case "ArrowLeft": return -1;
    case "ArrowRight": return 1;
    case "ArrowUp": return -columns;
    case "ArrowDown": return columns;
    default: return null;
  }
}

/** Las flechas mueven la elección; Espacio y Enter abren la elegida, esté
 * donde esté el foco. Dentro de una celda, eso lo hace la propia celda. */
export function useGalleryKeys({ items, columns, reveal, open }: {
  items: MediaItem[];
  columns: number;
  /** Trae a la vista la celda `index` y le da el foco. */
  reveal: (index: number) => void;
  open: (id: string) => void;
}): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || items.length === 0) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [role="menu"], [role="menubar"], [role="dialog"], [role="slider"]')) return;
      const { selectedId, select } = useSelection.getState();
      const at = items.findIndex(({ id }) => id === selectedId);

      if (event.key === " " || event.key === "Enter") {
        if (event.repeat || at === -1 || target?.closest('button, a[href], [role="button"]')) return;
        event.preventDefault();
        open(items[at].id);
        return;
      }
      const delta = deltaOf(event.key, columns);
      const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
        : delta === null ? null
        : at === -1 ? 0
        : at + delta;
      if (next === null) return;
      event.preventDefault();
      /* Arriba del todo o abajo del todo se queda donde está. */
      if (next < 0 || next >= items.length || next === at) return;
      select(items[next].id);
      reveal(next);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [items, columns, reveal, open]);
}
