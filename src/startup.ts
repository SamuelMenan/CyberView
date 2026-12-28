/* Lo que tiene que estar decidido antes del primer pintado: cuánto mide el
 * aparato en este monitor, y de qué color es. Después se vería cambiar. */

import { applyTheme, readSettings, watchSystemTheme } from "./services/settings";
import { useWindow } from "./store/window";
import type { WindowMode } from "./types/window";

/* Atajos para revisar en el navegador, que no tiene ventana que maximizar
 * ni la medida de la de verdad: `?mode=full` y `?scale=1.75`. Fuera de un
 * rango razonable se ignoran. */
function forced(): { mode?: WindowMode; scale?: number } {
  const query = new URLSearchParams(window.location.search);
  const mode = query.get("mode");
  const scale = Number(query.get("scale"));
  return {
    mode: mode === "full" || mode === "min" ? mode : undefined,
    scale: scale >= 1 && scale <= 6 ? scale : undefined,
  };
}

export function openWindow(): void {
  void useWindow.getState().open({ largeText: readSettings().largeText, ...forced() });
}

/**
 * Pone el tema guardado y se queda escuchando al sistema.
 *
 * Antes de montar, como la escala: aplicarlo después daría el parpadeo de
 * claro-a-oscuro que tiene cualquier web mal montada, y aquí el salto es
 * el aparato entero.
 *
 * El listener no se quita nunca, y es correcto: vive lo que vive la
 * ventana. Solo hace algo mientras el tema sea `system`, que es lo que
 * decide `applyTheme` cada vez.
 *
 * El store se lee con `readSettings` y no con `useSettings.getState()`
 * para no montar el store antes de tiempo desde `main.tsx`; los dos leen
 * lo mismo, y el store se sincroniza solo cuando alguien lo use.
 */
export function applyStoredTheme(): void {
  if (typeof document === "undefined") return;

  applyTheme(readSettings().theme);
  watchSystemTheme(() => applyTheme(readSettings().theme));
}
