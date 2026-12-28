import { useCallback, useMemo } from "react";
import { useImportRun } from "../../store/importRun";
import { useSettings } from "../../store/settings";
import type { MediaItem } from "../../types/media";
import { shortage } from "./space";
import { useDecisions } from "./useDecisions";
import { usePlan } from "./usePlan";

/** El plan, lo decidido sobre él, y si se puede empezar. */
export function useImportPlan(items: MediaItem[]) {
  const { plan, error, ...planned } = usePlan(items);
  const { error: verifyError, plan: _, ...decisions } = useDecisions(plan);
  const { resolutions, verifying } = decisions;
  const running = useImportRun((s) => s.status === "running");
  const summary = useImportRun((s) => s.summary);

  /* Un plan copiado entero se gasta en Rust: para repetir hay que
   * replanificar. Uno cortado o con fallos sí se puede reintentar. */
  const spent = summary !== null && !summary.cancelled && summary.failed === 0;
  /* Tras un intento el cálculo ya no vale: parte de lo planeado está
   * copiado y el hueco es otro. */
  const missing = useMemo(
    () => (plan === null || summary !== null ? null : shortage(plan, resolutions)),
    [plan, resolutions, summary],
  );
  const canStart = plan !== null && plan.entries.length > 0 && !spent && !running && verifying === null && missing === null;

  const start = useCallback(() => {
    if (canStart) useImportRun.getState().start(plan.id, resolutions, {
      verify: useSettings.getState().verifyCopies,
      sources: new Map(plan.entries.map(({ id, source }) => [id, source])),
      already: plan.entries.filter(({ status }) => status === "identicalDuplicate").map(({ source }) => source),
    });
  }, [canStart, plan, resolutions]);

  return { ...planned, ...decisions, plan, error: error ?? verifyError, missing, canStart, start };
}
