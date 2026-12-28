/* Lo que tiene que estar decidido antes del primer pintado: cuánto mide el
 * aparato en este monitor, y de qué color es. Después se vería cambiar. */

import { applyTheme, readSettings, watchSystemTheme } from "../services/settings";
import { useWindow } from "../store/window";
import type { WindowMode } from "../types/window";
import { crossfade, wakeMotion } from "../utils/motion";

export function prepare(forced: { mode?: WindowMode; scale?: number }): void {
  const { largeText, theme } = readSettings();
  void useWindow.getState().open({ largeText, ...forced });
  applyTheme(theme);
  /* Vive lo que vive la ventana, así que no se quita. Solo cambia algo
   * mientras el tema sea «el del sistema». */
  watchSystemTheme(() => crossfade(() => applyTheme(readSettings().theme)));
  setTimeout(wakeMotion, 600);
}
