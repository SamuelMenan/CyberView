import { useLayoutEffect, useRef, type RefObject } from "react";
import { canMove, copyOf, dropAfter, ghostBox, play, type Spring } from "../utils/motion";

interface Leaving {
  /** Dónde se deja la copia. Tiene que seguir ahí cuando esto ya no esté. */
  host: (element: HTMLElement) => HTMLElement | null;
  frames: Keyframe[];
  spring: Spring;
  where?: "over" | "under";
  /** Para no despedirse siempre. */
  when?: () => boolean;
  /** Último retoque a la copia. */
  adjust?: (copy: HTMLElement) => void;
}

/** Despide a un elemento cuando React lo quita. */
export function useLeave(ref: RefObject<HTMLElement | null>, leaving: Leaving): void {
  const latest = useRef(leaving);
  const shown = useRef<HTMLElement | null>(null);
  latest.current = leaving;
  /* El elemento puede ser otro que al montar: vale el último. */
  useLayoutEffect(() => { shown.current = ref.current; });
  useLayoutEffect(() => {
    return () => {
      const element = shown.current;
      if (!element) return;
      const { host, frames, spring, where, when, adjust } = latest.current;
      const parent = host(element);
      if (!canMove() || !parent || (when && !when())) return;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const copy = copyOf(element);
      const scrolled = [element, ...element.querySelectorAll("*")]
        .map((from, index) => ({ index, left: from.scrollLeft, top: from.scrollTop }))
        .filter(({ left, top }) => left !== 0 || top !== 0);
      /* Después del cambio y antes de pintar. Si el elemento sigue en la
       * página no se iba: es el doble montaje de desarrollo. */
      queueMicrotask(() => {
        if (element.isConnected || !parent.isConnected) return;
        const box = ghostBox(parent, rect, where);
        box.append(copy);
        const parts = [copy, ...copy.querySelectorAll("*")];
        for (const { index, left, top } of scrolled) parts[index]?.scrollTo(left, top);
        adjust?.(copy);
        dropAfter(box, play(copy, frames, spring));
      });
    };
  }, []);
}
