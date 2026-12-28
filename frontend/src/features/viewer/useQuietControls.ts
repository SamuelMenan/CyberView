import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";

const QUIET_AFTER_MS = 2500;
const CHROME = ".viewer-chrome";

/** A pantalla completa los mandos se apartan solos. Nunca con un menú
 * abierto, con el puntero encima o con el teclado puesto en uno. */
export function useQuietControls(root: RefObject<HTMLElement | null>, fullscreen: boolean, held: boolean) {
  const [quiet, setQuiet] = useState(false);
  const lastActivity = useRef(0);
  const hovering = useRef(false);
  const wake = useCallback(() => { lastActivity.current = Date.now(); setQuiet(false); }, []);

  useEffect(() => {
    if (fullscreen) root.current?.focus({ preventScroll: true });
  }, [fullscreen, root]);

  useEffect(() => {
    wake();
    if (!fullscreen) return;
    const timer = window.setInterval(() => {
      const focused = document.activeElement;
      const using = focused !== root.current && root.current?.contains(focused) && focused?.matches(":focus-visible");
      if (!held && !using && !hovering.current && Date.now() - lastActivity.current > QUIET_AFTER_MS) setQuiet(true);
    }, 500);
    document.addEventListener("keydown", wake);
    return () => { window.clearInterval(timer); document.removeEventListener("keydown", wake); };
  }, [fullscreen, held, root, wake]);

  const handlers = {
    onPointerMove: (event: PointerEvent) => {
      hovering.current = Boolean((event.target as HTMLElement).closest(CHROME));
      wake();
    },
    onPointerLeave: () => { hovering.current = false; },
    onPointerDown: (event: PointerEvent) => {
      wake();
      if (!(event.target as HTMLElement).closest("button,select,input")) root.current?.focus({ preventScroll: true });
    },
    onWheel: wake,
    onFocusCapture: wake,
  };
  return { quiet, handlers };
}
