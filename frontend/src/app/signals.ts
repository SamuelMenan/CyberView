/* Lo que el aparato cuenta fuera de su pantalla: el sonido y el avance en
 * la barra de tareas, que se ve también con la ventana minimizada. */
import { cameraCards } from "../services/drives";
import { subscribe } from "../services/events";
import { chime, type Chime } from "../services/sound";
import { setTaskbarProgress } from "../services/window";
import { useDrives } from "../store/drives";
import { useImportRun } from "../store/importRun";
import { useLibrary } from "../store/library";
import { say } from "../store/osd";
import { useSettings } from "../store/settings";
import { STRINGS } from "../strings";

const sound = (name: Chime) => {
  if (useSettings.getState().sounds) void chime(name).catch(() => {});
};

/** Vive lo que vive la ventana, así que no se quita. */
export function startSignals(): void {
  useDrives.subscribe((now, before) => {
    /* La que ya estaba al abrir no se acaba de conectar. */
    if (!before.known) return;
    const { root } = useLibrary.getState();
    const removed = before.drives.some(({ mount }) => root?.startsWith(mount) && !now.drives.some((drive) => drive.mount === mount));
    if (removed) say(STRINGS.osd.cardRemoved);
    const old = cameraCards(before.drives).map(({ mount }) => mount);
    if (cameraCards(now.drives).some(({ mount }) => !old.includes(mount))) sound("card");
  });

  void subscribe({ "window:busy": () => say(STRINGS.osd.stillCopying) }).catch(() => {});

  let shown: number | null = null;
  useImportRun.subscribe((now, before) => {
    const percent = now.status !== "running" ? null : Math.round(now.fraction * 100);
    if (percent !== shown) {
      shown = percent;
      void setTaskbarProgress(percent).catch(() => {});
    }
    if (now.status === "done" && before.status === "running" && now.summary && !now.summary.cancelled && now.summary.copied > 0) sound("done");
  });
}
