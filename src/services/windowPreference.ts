/* En qué modo abrir.
 *
 * Arranca en completo, como hacía WMP: la skin era algo a lo que
 * cambiabas, no de lo que escapabas. Pero la decisión es del usuario, así
 * que se recuerda y la próxima vez abre donde lo dejó.
 *
 * Vive en `localStorage` y no en los ajustes: esto es **estado de
 * ventana**, no una preferencia de producto. Va con la máquina, no con la
 * cuenta, y no tiene sentido sincronizarlo ni exportarlo.
 *
 * Toda lectura y escritura va envuelta: `localStorage` lanza en ventana
 * privada y con los datos de sitio bloqueados, y no poder recordar el
 * modo no es motivo para que el programa no arranque.
 */

import type { WindowMode } from "../hooks/useWindowMode";

/* La `v2` no es versionado por costumbre: la versión anterior GUARDABA
 * el resultado de un sondeo que corría contra el propio arranque, así
 * que un "min" ahí dentro puede ser lo que el usuario quería o puede ser
 * la carrera perdida. Como no hay forma de distinguirlos, se empieza de
 * cero y se vuelve al defecto una vez. */
const KEY = "cv.window.mode.v2";

/** Completo por defecto: es lo que quiere quien acaba de meter una tarjeta. */
export const DEFAULT_MODE: WindowMode = "full";

export function readPreferredMode(): WindowMode {
  try {
    const stored = localStorage.getItem(KEY);
    return stored === "min" || stored === "full" ? stored : DEFAULT_MODE;
  } catch {
    return DEFAULT_MODE;
  }
}

export function writePreferredMode(mode: WindowMode): void {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* Sin persistencia el programa funciona igual; solo olvida. */
  }
}
