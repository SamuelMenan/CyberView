import { useEffect } from "react";

import { launchPaths } from "../services/files";
import { useLibrary } from "../store/library";
import { scanDropped } from "../store/scanSession";
import { useSelection } from "../store/selection";
import { useSettings } from "../store/settings";
import { useUi } from "../store/ui";
import { keepOnTop } from "../services/window";

/** Lo que hace el programa nada más abrirse: enseñar los archivos con los
 * que lo abrieron, y ponerse encima de los demás si así se quedó. */
export function useLaunch(): void {
  const alwaysOnTop = useSettings((s) => s.alwaysOnTop);
  useEffect(() => { void keepOnTop(alwaysOnTop).catch(() => {}); }, [alwaysOnTop]);

  useEffect(() => {
    let stop = () => {};
    launchPaths().then((paths) => {
      if (paths.length === 0) return;
      /* Un archivo suelto se abre; varios, o una carpeta, se enseñan. */
      stop = useLibrary.subscribe(({ status, items }) => {
        if (status !== "complete" || items.length === 0) return;
        stop();
        if (items.length > 1) return useUi.getState().setView("library");
        useSelection.getState().select(items[0].id);
        useUi.getState().setView("viewer");
      });
      return scanDropped(paths);
    }).catch(() => stop());
    return () => stop();
  }, []);
}
