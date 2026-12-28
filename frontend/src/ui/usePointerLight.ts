import { useMemo, type PointerEvent } from "react";

/** Dónde está el ratón sobre una pieza, de −1 a 1 en cada eje, para que su
 * CSS la haga reaccionar. Va a la hoja de estilos sin repintar React. */
export function usePointerLight() {
  return useMemo(() => {
    const set = (element: HTMLElement, x: number, y: number) => {
      element.style.setProperty("--light-x", x.toFixed(3));
      element.style.setProperty("--light-y", y.toFixed(3));
    };
    return {
      onPointerMove: ({ currentTarget, clientX, clientY }: PointerEvent<HTMLElement>) => {
        const box = currentTarget.getBoundingClientRect();
        const along = (at: number, from: number, size: number) => Math.max(-1, Math.min(1, ((at - from) / size) * 2 - 1));
        set(currentTarget, along(clientX, box.left, box.width), along(clientY, box.top, box.height));
      },
      onPointerLeave: ({ currentTarget }: PointerEvent<HTMLElement>) => set(currentTarget, 0, 0),
    };
  }, []);
}
