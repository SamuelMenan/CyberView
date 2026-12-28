import { useEffect, type RefObject } from "react";
import { clearWindowShape, flattenPath, setWindowShape } from "../../services/shape";
import { clientOffset } from "../../services/window";
import type { ShellPaths } from "./geometry";

// Serializa órdenes ya enviadas: un clear nunca queda detrás de un set tardío.
let pending: Promise<void> = Promise.resolve();

export function useShellRegion(
  outline: RefObject<SVGPathElement | null>,
  parts: ShellPaths | null,
  shaped: boolean,
  dpr: number,
): void {
  useEffect(() => {
    let live = true;
    const path = outline.current;
    const points = shaped && path && parts ? flattenPath(path, dpr, 0) : null;
    pending = pending.then(async () => {
      if (!live) return;
      if (!shaped) {
        await clearWindowShape();
      } else if (points?.length) {
        const offset = await clientOffset();
        if (!live) return;
        await setWindowShape(points.map(p => ({ x: p.x + offset.x, y: p.y + offset.y })));
      }
    }).catch(() => {
      // En navegador no existe región; un fallo nativo conserva la ventana utilizable.
    });
    return () => { live = false; };
  }, [outline, parts, shaped, dpr]);
}
