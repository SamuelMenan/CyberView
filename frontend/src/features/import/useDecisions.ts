import { useCallback, useMemo, useRef, useState } from "react";
import { toCvError } from "../../services/errors";
import { verifyEntries } from "../../services/import";
import type { ImportPlan, Verification } from "../../types/import";
import type { Resolution } from "../../types/importRun";
import type { CvErrorPayload } from "../../types/ipc";

export type Resolutions = Record<string, Resolution>;

interface Decisions {
  plan: ImportPlan | null;
  resolutions: Resolutions;
  verdicts: Record<string, Verification>;
  /** La entrada que se está comprobando. De una en una. */
  verifying: string | null;
  error: CvErrorPayload | null;
}
const NONE: Omit<Decisions, "plan"> = { resolutions: {}, verdicts: {}, verifying: null, error: null };

/** Qué se hace con cada conflicto. Pertenece a UN plan: con otro se empieza
 * de cero, aunque los identificadores se repitan. */
export function useDecisions(plan: ImportPlan | null) {
  const [stored, setStored] = useState<Decisions>({ plan, ...NONE });
  const mine = stored.plan === plan ? stored : { plan, ...NONE };
  const latest = useRef(mine);
  latest.current = mine;

  const update = useCallback((change: (now: Decisions) => Partial<Decisions>) => {
    const now = latest.current;
    latest.current = { ...now, ...change(now) };
    setStored(latest.current);
  }, []);

  const resolve = useCallback((id: string, value: Resolution) => {
    if (latest.current.plan === null || latest.current.verifying !== null) return;
    update(({ resolutions }) => ({ resolutions: { ...resolutions, [id]: value } }));
  }, [update]);

  const conflicts = useMemo(() => plan?.entries.filter((entry) => entry.status === "conflict") ?? [], [plan]);
  const applyToAll = useCallback((value: Resolution) => {
    if (latest.current.verifying !== null) return;
    update(() => ({ resolutions: Object.fromEntries(conflicts.map((entry) => [entry.id, value])) }));
  }, [conflicts, update]);

  /** Mira el contenido de los dos archivos. Si son el mismo, se salta. */
  const verify = useCallback(async (id: string) => {
    const target = latest.current.plan;
    if (target === null || latest.current.verifying !== null) return;
    update(() => ({ verifying: id, error: null }));
    let found: Verification | undefined;
    let error: CvErrorPayload | null = null;
    try {
      found = (await verifyEntries(target.id, [id])).find((result) => result.id === id);
    } catch (reason) {
      error = toCvError(reason);
    }
    if (latest.current.plan !== target) return;
    update(({ verdicts, resolutions }) => ({
      verifying: null,
      error,
      verdicts: found ? { ...verdicts, [id]: found } : verdicts,
      resolutions: found?.identical ? { ...resolutions, [id]: "skip" } : resolutions,
    }));
  }, [update]);

  return { ...mine, conflicts, resolve, applyToAll, verify };
}
