import { useLayoutEffect, useRef, type RefObject } from "react";
import type { View } from "../../store/ui";
import { play } from "../../utils/motion";

/** El orden del menú: decide si la pantalla nueva llega de arriba o de abajo. */
const ORDER: View[] = ["welcome", "home", "library", "import", "settings", "cache", "diagnostics", "about"];

/** La pantalla nueva llega desde un poco más atrás y se asienta. */
export function useScene(content: RefObject<HTMLElement | null>, view: View): void {
  const shown = useRef(view);
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = view;
    /* Entre la galería y el visor es la foto la que hace el viaje. */
    if (before === view || view === "viewer" || before === "viewer" && view === "library") return;
    if (!content.current) return;
    const way = ORDER.indexOf(view) >= ORDER.indexOf(before) ? 1 : -1;
    play(content.current, [
      { opacity: 0, transform: `translateY(${way * 3}%) scale(0.965)` },
      { opacity: 1, offset: 0.45 },
      { opacity: 1, transform: "none" },
    ], "move");
  }, [content, view]);
}
