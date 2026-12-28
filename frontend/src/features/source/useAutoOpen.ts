/* Abrir la cámara recién conectada, si así se ha elegido. */

import { useEffect } from "react";

import { cameraCards } from "../../services/drives";
import { useDrives } from "../../store/drives";
import { useImportRun } from "../../store/importRun";
import { useSettings } from "../../store/settings";
import { useUi } from "../../store/ui";

/** Donde cambiar lo que se ve no interrumpe nada. */
const IDLE = new Set(["home", "library"]);

export function useAutoOpen(open: (mount: string) => unknown): void {
  useEffect(() => useDrives.subscribe((now, before) => {
    if (now.drives === before.drives) return;
    const had = new Set(cameraCards(before.drives).map(({ mount }) => mount));
    const card = cameraCards(now.drives).find(({ mount }) => !had.has(mount));
    if (!card || !useSettings.getState().openCards) return;
    if (!IDLE.has(useUi.getState().view) || useImportRun.getState().status === "running") return;
    void open(card.mount);
  }), [open]);
}
