import { useEffect, type RefObject } from "react";
import { clearWindowShape, flattenPath, setWindowShape } from "../../services/shape";
import { queueRegion } from "../../services/regionQueue";
import { clientOffset, isWindowMaximized } from "../../services/window";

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
    queueRegion(async () => {
      if (!live) return;
      if (!outline) {
        await clearWindowShape();
      } else {
        /* Maximizada nunca lleva silueta: es que va camino del tamaño
         * completo y el modo aún no ha llegado. */
        const [offset, maximized] = await Promise.all([clientOffset(), isWindowMaximized()]);
        if (!live || maximized || !path.current) return;
        const points = flattenPath(path.current, dpr, 0);
        if (points.length > 0) await setWindowShape(points.map((p) => ({ x: p.x + offset.x, y: p.y + offset.y })));
      }
    });
    return () => { live = false; };
  }, [path, outline, dpr]);
}
