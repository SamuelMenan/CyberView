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

import { isWindowMaximized, lockToChassis, onWindowResized, unlockSize } from "../services/window";
import { readPreferredMode, writePreferredMode } from "../services/windowPreference";
import { chassisSize, scaleForScreen } from "../utils/scale";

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
  /* Arranca en el modo con el que se pidió abrir, no en uno fijo:
   * suponer el contrario y corregir al primer sondeo haría parpadear el
   * título y el menú en cada arranque. */
  const [mode, setMode] = useState<WindowMode>(() => forcedMode() ?? readPreferredMode());

  useEffect(() => {
    if (forcedMode() !== null) return;

    let live = true;
    let unlisten: (() => void) | null = null;

    const read = () => {
      void isWindowMaximized()
        .then((maximized) => {
          if (!live) return;

          const next: WindowMode = maximized ? "full" : "min";
          setMode(next);
          /* Se recuerda el modo en el que el usuario deja la ventana, para
           * abrir ahí la próxima vez. */
          writePreferredMode(next);

          /* A tamaño completo la ventana es una caja y se puede
           * redimensionar; al volver a mínimo vuelve a ser una skin y se
           * fija, porque la silueta solo es correcta a su proporción. */
          if (maximized) {
            void unlockSize().catch(() => {});
            return;
          }
          const { width, height } = chassisSize(
            scaleForScreen(window.screen.width, window.screen.height),
          );
          void lockToChassis(width, height).catch(() => {});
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
