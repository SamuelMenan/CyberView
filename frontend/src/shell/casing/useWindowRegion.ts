import { useEffect, type RefObject } from "react";
import { clearWindowShape, flattenPath, setWindowShape } from "../../services/shape";
import { clientOffset } from "../../services/window";

/* En fila: un «quitar» nunca adelanta a un «poner» que llegó tarde. */
let pending: Promise<void> = Promise.resolve();

/**
 * Recorta la ventana de Windows al mismo trazo que se está pintando.
 * `outline` vacío deja la ventana rectangular.
 */
export function useWindowRegion(
  path: RefObject<SVGPathElement | null>,
  outline: string,
  dpr: number,
): void {
  useEffect(() => {
    let live = true;
    const points = outline && path.current ? flattenPath(path.current, dpr, 0) : null;
    pending = pending.then(async () => {
      if (!live) return;
      if (!outline) {
        await clearWindowShape();
      } else if (points?.length) {
        const offset = await clientOffset();
        if (!live) return;
        await setWindowShape(points.map((p) => ({ x: p.x + offset.x, y: p.y + offset.y })));
      }
    }).catch(() => {
      /* Callado a propósito: en el navegador no hay región, y si Windows
       * la rechaza la ventana sigue siendo usable, solo que cuadrada. */
    });
    return () => { live = false; };
  }, [path, outline, dpr]);
}
