/* Soltar cosas sobre la ventana. `SPEC.md` §24.
 *
 * Una carpeta, un `DCIM` o un puñado de archivos: los tres significan
 * "mira aquí" y acaban en el mismo sitio que el botón, que es lo que pide
 * `PLAN.md` §6. Aquí no se decide nada sobre las rutas —si son carpetas,
 * si existen, si hay que aplanarlas— porque eso lo sabe Rust, que es el
 * dueño del disco.
 *
 * # Por qué no `onDragOver` de HTML
 *
 * Porque el WebView no ve rutas. El `DataTransfer` de un navegador da un
 * `File` con su contenido, no la ruta en disco, y sin ruta no hay nada
 * que escanear ni que importar. Tauri emite las rutas de verdad por su
 * propio canal, y `dragDropEnabled` viene puesto: es el `preventDefault`
 * del navegador el que hay que evitar, no al revés.
 */

import { useEffect, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import type { UnlistenFn } from "@tauri-apps/api/event";

interface DropTarget {
  /** Hay algo encima de la ventana esperando a soltarse. */
  over: boolean;
}

export function useDropTarget(onDrop: (paths: string[]) => void): DropTarget {
  const [over, setOver] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let unlisten: UnlistenFn | null = null;

    /* Fuera de Tauri —el `?demo=1` de Chrome— no existe este canal, y eso
     * no es un fallo que enseñar: el programa funciona igual con el botón.
     *
     * # Por qué un try y no solo el `.catch` de abajo
     *
     * Porque sin Tauri esto revienta ANTES de que haya promesa:
     * `getCurrentWebview()` lee `window.__TAURI_INTERNALS__.metadata`, que
     * no existe, y lanza en el acto. El `.catch` de una promesa que nunca
     * llega a construirse no atrapa nada, así que el error subía hasta el
     * límite de fallos y la ventana entera salía en CYBERVIEW STOPPED —
     * justo en `?demo=1`, que es donde se revisa lo visual. */
    try {
      void getCurrentWebview()
        .onDragDropEvent((event) => {
          if (cancelled) return;

          switch (event.payload.type) {
            case "enter":
            case "over":
              setOver(true);
              break;

            case "drop":
              setOver(false);
              /* Soltar sin rutas pasa: arrastrar texto seleccionado desde
               * otra ventana llega hasta aquí con la lista vacía. Es un
               * gesto sin sentido, no un error que contar. */
              if (event.payload.paths.length > 0) onDrop(event.payload.paths);
              break;

            /* `leave` llega también DESPUÉS de soltar en algunas versiones,
             * así que apagar el resaltado aquí es idempotente a propósito. */
            default:
              setOver(false);
          }
        })
        .then((off) => {
          if (cancelled) {
            off();
            return;
          }
          unlisten = off;
        })
        .catch(() => {});
    } catch {
      /* Sin Tauri no hay canal que escuchar, y no hay nada que contar. */
    }

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [onDrop]);

  return { over };
}
