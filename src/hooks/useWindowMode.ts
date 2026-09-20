/* En qué modo está la ventana.
 *
 * Son los dos modos que tenía WMP, y cada uno tiene su propia referencia
 * en `CLAUDE.md`:
 *
 *   min   la silueta flotante recortada. Sin franja de título y sin barra
 *         de menús — el menú se abre desde el orbe.
 *   full  el rectángulo acoplado: título, menú en banda propia, y debajo
 *         la aplicación.
 *
 * Lo decide si la ventana está maximizada. Se escucha el redimensionado y
 * no un evento de "maximizado", porque tal evento no existe: maximizar ES
 * un redimensionado, y arrastrar el borde hasta llenar la pantalla
 * también debería contar.
 */

import { useEffect, useState } from "react";

import { isWindowMaximized, onWindowResized } from "../services/window";

export type WindowMode = "min" | "full";

/* Fuera de Tauri no hay ventana que preguntar, y el sistema visual se
 * revisa en Chrome (`VISUAL.md` §8). Sin esto, el modo completo no se
 * puede mirar en ninguna parte salvo maximizando la app de verdad, que
 * es justo cuando cuesta más iterar. `?mode=full` lo fuerza. */
function forcedMode(): WindowMode | null {
  if (typeof window === "undefined") return null;
  const asked = new URLSearchParams(window.location.search).get("mode");
  return asked === "full" || asked === "min" ? asked : null;
}

export function useWindowMode(): WindowMode {
  /* Arranca en `min` porque es como se abre la ventana. Suponer `full` y
   * corregir haría parpadear el título y el menú en cada arranque. */
  const [mode, setMode] = useState<WindowMode>(() => forcedMode() ?? "min");

  useEffect(() => {
    if (forcedMode() !== null) return;

    let live = true;
    let unlisten: (() => void) | null = null;

    const read = () => {
      void isWindowMaximized()
        .then((maximized) => {
          if (live) setMode(maximized ? "full" : "min");
        })
        /* Fuera de Tauri —en el navegador, donde se revisa el sistema
         * visual— esto no existe. Quedarse en `min` es lo correcto: es
         * el modo que enseña la silueta, que es lo que se va a mirar. */
        .catch(() => {});
    };

    read();
    void onWindowResized(read).then((off) => {
      if (live) unlisten = off;
      else off();
    });

    return () => {
      live = false;
      unlisten?.();
    };
  }, []);

  return mode;
}
