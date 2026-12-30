/* Lo que tiene que estar decidido antes del primer pintado: cuánto mide el
 * aparato en este monitor, y de qué color es. Después se vería cambiar. */

import { applyTheme, readSettings, watchSystemTheme } from "../services/settings";
import { useWindow } from "../store/window";
import type { WindowMode } from "../types/window";
import { crossfade, wakeMotion } from "../utils/motion";
import { hideBrokenImages } from "../ui/brokenImages";
import { startSignals } from "./signals";

/** Con tope: si el montaje se atasca, la ventana sale igual. */
const MOUNT_MS = 1500;
/** Lo que tarda en asentarse el aparato al aparecer. */
const OPENING_MS = 1200;

/** Lo llama `App` cuando ya está en la página. */
export let appMounted = (): void => {};
const mounted = new Promise<void>((done) => {
  appMounted = done;
  setTimeout(done, MOUNT_MS);
}).then(() => {
  const root = document.documentElement;
  root.dataset.opening = "";
  setTimeout(() => delete root.dataset.opening, OPENING_MS);
});

export function prepare(forced: { mode?: WindowMode; scale?: number }): void {
  const { largeText, theme } = readSettings();
  void useWindow.getState().open({ largeText, ...forced, ready: mounted });
  applyTheme(theme);
  /* Vive lo que vive la ventana, así que no se quita. Solo cambia algo
   * mientras el tema sea «el del sistema». */
  watchSystemTheme(() => crossfade(() => applyTheme(readSettings().theme)));
  setTimeout(wakeMotion, 600);
  startSignals();
  hideBrokenImages();
}
