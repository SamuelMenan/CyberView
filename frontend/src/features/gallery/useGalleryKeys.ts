import { useEffect } from "react";
import { useSelection } from "../../store/selection";
import type { MediaItem } from "../../types/media";
import { verticalFrom, type Row } from "../../utils/gridRows";
import type { Reach } from "./GalleryCell";

/** A dónde lleva cada tecla desde `at`, o `null` si no es de mover. */
function target(key: string, at: number, last: number, rows: Row[], page: () => number): number | null {
  switch (key) {
    case "Home": return 0;
    case "End": return last;
    case "ArrowLeft": return at - 1;
    case "ArrowRight": return at + 1;
    case "ArrowUp": return verticalFrom(rows, at, -1);
    case "ArrowDown": return verticalFrom(rows, at, 1);
    case "PageUp": return pageFrom(rows, at, -1, page());
    case "PageDown": return pageFrom(rows, at, 1, page());
    default: return null;
  }
}

/** Las flechas mueven la elección; Espacio y Enter abren la elegida, esté
 * donde esté el foco. Dentro de una celda, eso lo hace la propia celda. */
function pageFrom(rows: Row[], from: number, delta: 1 | -1, lines: number): number {
  let at = from;
  for (let line = 0; line < lines; line++) at = verticalFrom(rows, at, delta);
  return at;
}

export function useGalleryKeys({ items, rows, page, choose, reveal, open }: {
  items: MediaItem[];
  rows: Row[];
  /** Cuántas filas se ven. */
  page: () => number;
  choose: (id: string, reach: Reach) => void;
  /** Trae a la vista la celda `index` y le da el foco. */
  reveal: (index: number) => void;
  open: (id: string) => void;
}): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || items.length === 0) return;
      const from = event.target instanceof Element ? event.target : null;
      if (from?.closest('input, textarea, select, [role="menu"], [role="menubar"], [role="dialog"], [role="slider"]')) return;
      const { selectedId, chosen, select } = useSelection.getState();
      const at = items.findIndex(({ id }) => id === selectedId);

      if (event.key === " " || event.key === "Enter") {
        if (event.repeat || at === -1 || from?.closest('button, a[href], [role="button"]')) return;
        event.preventDefault();
        open(items[at].id);
        return;
      }
      if (event.key === "Escape" && chosen.size > 0) {
        event.preventDefault();
        select(selectedId);
        return;
      }
      const moved = target(event.key, at, items.length - 1, rows, page);
      if (moved === null) return;
      const next = at === -1 ? 0 : moved;
      event.preventDefault();
      /* Arriba del todo o abajo del todo se queda donde está. */
      if (next < 0 || next >= items.length || next === at) return;
      choose(items[next].id, event.shiftKey ? "range" : "one");
      reveal(next);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [items, rows, page, choose, reveal, open]);
}
