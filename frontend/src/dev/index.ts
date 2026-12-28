/* Todo lo que es de desarrollo, por una sola puerta. `main.tsx` solo la
 * abre en desarrollo: nada de esto llega a la versión final. */

import type { WindowMode } from "../types/window";
import { installEdgeDebug, seedDemo } from "./fixture";
import { installMediaProbe } from "./media";

/* Atajos para revisar en el navegador, que no tiene ventana que maximizar
 * ni la medida de la de verdad: `?mode=full` y `?scale=1.75`. Fuera de un
 * rango razonable se ignoran. */
export function forcedWindow(): { mode?: WindowMode; scale?: number } {
  const query = new URLSearchParams(window.location.search);
  const mode = query.get("mode");
  const scale = Number(query.get("scale"));
  return {
    mode: mode === "full" || mode === "min" ? mode : undefined,
    scale: scale >= 1 && scale <= 6 ? scale : undefined,
  };
}

/** Antes de montar: sembrar después haría parpadear la pantalla vacía. */
export function installDev(): void {
  seedDemo();
  installEdgeDebug();
  installMediaProbe();
}
