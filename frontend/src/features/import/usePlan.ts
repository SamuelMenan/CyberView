import { useCallback, useEffect, useMemo, useState } from "react";
import { chooseFolder } from "../../services/dialog";
import { toCvError } from "../../services/errors";
import { cancelPlan, defaultDestination, planImport } from "../../services/import";
import { useImportRun } from "../../store/importRun";
import { templateOf } from "../../services/settings";
import { useSettings } from "../../store/settings";
import type { ImportPlan } from "../../types/import";
import type { CvErrorPayload } from "../../types/ipc";
import type { MediaItem } from "../../types/media";

export interface PlanProgress { done: number; total: number }

let requests = 0;

/** Adónde se copia y el plan para hacerlo.
 *
 * Cada petición lleva un nombre propio y su respuesta solo vale mientras
 * siga siendo la última: así un plan viejo no puede ejecutarse. */
export function usePlan(items: MediaItem[]) {
  /* La carpeta de Ajustes; si no hay, la que sugiere Windows. Cambiarla
   * aquí vale para esta importación, no toca el ajuste. */
  const [destination, setDestination] = useState(() => useSettings.getState().destination);
  const layout = useSettings(templateOf);
  /* Las rutas y no la lista: ponerle una estrella a una foto no cambia el
   * plan, y rehacerlo borraría el resultado que se está leyendo. */
  const paths = items.map((item) => item.path).join("\n");
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<CvErrorPayload | null>(null);
  const [answer, setAnswer] = useState<{ id: string; plan: ImportPlan | null; error: CvErrorPayload | null } | null>(null);
  const [progress, setProgress] = useState<({ id: string } & PlanProgress) | null>(null);
  const resetRun = useImportRun((s) => s.reset);

  useEffect(() => {
    if (destination !== null) return;
    let live = true;
    defaultDestination().then(
      (folder) => { if (live) setDestination((chosen) => chosen ?? folder); },
      (reason: unknown) => { if (live) setFailure(toCvError(reason)); },
    );
    return () => { live = false; };
  }, [destination]);

  const request = useMemo(
    () => (destination === null || paths === ""
      ? null
      : { id: `plan-request-${Date.now()}-${requests++}`, attempt, destination, layout, sources: paths.split("\n") }),
    [attempt, destination, layout, paths],
  );

  useEffect(() => {
    resetRun();
    setFailure(null);
    if (request === null) return;
    const { id, sources } = request;
    let live = true;
    const settle = (plan: ImportPlan | null, error: CvErrorPayload | null) => {
      if (!live) return;
      live = false;
      setAnswer({ id, plan, error });
    };
    planImport(id, sources, request.destination, ({ done, total }) => {
      if (live) setProgress({ id, done, total });
    }, request.layout).then((plan) => settle(plan, null), (reason: unknown) => settle(null, toCvError(reason)));
    return () => {
      /* Se salió de la pantalla o se pidió otro: que deje de leer la
       * tarjeta. Si ya había terminado no hay nada que cortar. */
      if (live) void cancelPlan(id).catch(() => {});
      live = false;
    };
  }, [request, resetRun]);

  const changeDestination = useCallback(async () => {
    try {
      const folder = await chooseFolder();
      if (folder === null) return;
      setDestination(folder);
      // Elegir la misma carpeta también vuelve a mirarla.
      setAttempt((n) => n + 1);
    } catch (reason) {
      setFailure(toCvError(reason));
    }
  }, []);

  const mine = request !== null && answer?.id === request.id ? answer : null;
  const error = failure ?? mine?.error ?? null;
  return {
    destination,
    changeDestination,
    plan: mine?.plan ?? null,
    error,
    planning: error === null && (destination === null || (request !== null && mine === null)),
    progress: progress !== null && progress.id === request?.id && mine === null ? progress : null,
  };
}
