/* Dónde estaba la ventana pequeña la última vez. */

import { availableMonitors, getCurrentWindow, PhysicalPosition } from "@tauri-apps/api/window";
import { noteCorner, readCorner, type Corner } from "./memory";

interface Box { x: number; y: number; width: number; height: number }

/** Si el centro de la ventana cae en algún monitor. El de la última vez
 * puede no estar enchufado, y una ventana fuera de la vista no se puede
 * traer de vuelta: no tiene marco ni sale en ningún menú. */
export const lands = ({ x, y }: Corner, size: { width: number; height: number }, screens: Box[]): boolean => {
  const [cx, cy] = [x + size.width / 2, y + size.height / 2];
  return y >= Math.min(...screens.map((screen) => screen.y))
    && screens.some((screen) => cx >= screen.x && cx < screen.x + screen.width && cy >= screen.y && cy < screen.y + screen.height);
};

/** Antes de enseñarla. */
export async function returnToPlace(): Promise<void> {
  const corner = readCorner();
  if (corner === null) return;
  const win = getCurrentWindow();
  const [size, monitors] = await Promise.all([win.outerSize(), availableMonitors()]);
  const screens = monitors.map(({ position, size: { width, height } }) => ({ x: position.x, y: position.y, width, height }));
  if (lands(corner, size, screens)) await win.setPosition(new PhysicalPosition(corner.x, corner.y));
}

const SETTLE_MS = 400;

/** Apunta dónde queda después de moverla, si `worth` dice que cuenta. */
export async function watchPlace(worth: () => boolean): Promise<void> {
  const win = getCurrentWindow();
  let timer: number | undefined;
  await win.onMoved(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (!worth()) return;
      /* Minimizada o maximizada, Windows da un sitio que no es el suyo. */
      void Promise.all([win.isMinimized(), win.isMaximized(), win.outerPosition()]).then(([low, high, { x, y }]) => {
        if (!low && !high && worth()) noteCorner({ x, y });
      }, () => {});
    }, SETTLE_MS);
  });
}
