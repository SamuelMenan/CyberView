import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { chooseFolder } from "../../services/dialog";
import { defaultDestination, planImport, verifyEntries } from "../../services/import";
import { toCvError } from "../../services/errors";
import { useImportRun } from "../../store/importRun";
import type { CvErrorPayload } from "../../types/ipc";
import type { ImportPlan, Verification } from "../../types/import";
import type { Resolution } from "../../types/importRun";
import type { MediaItem } from "../../types/media";

interface PlanState {
  items: MediaItem[];
  destination: string;
  status: "planning" | "ready" | "error";
  plan: ImportPlan | null;
}
type Choices = Record<string, Resolution>;

/** Plan y decisiones pertenecen a una versión exacta del origen y destino. */
export function useImportPlan(items: MediaItem[]) {
  const [destination, setDestination] = useState<string | null>(null);
  const [planRequest, setPlanRequest] = useState(0);
  const [state, setState] = useState<PlanState | null>(null);
  const [error, setError] = useState<CvErrorPayload | null>(null);
  const [resolutions, setResolutions] = useState<Choices>({});
  const [verdicts, setVerdicts] = useState<Record<string, Verification>>({});
  const [verifying, setVerifying] = useState<Set<string>>(new Set());
  const revision = useRef(0);
  const destinationRevision = useRef(0);
  const active = useRef(true);
  const inFlight = useRef(new Set<string>());
  const runStatus = useImportRun(s => s.status);
  /* Un plan copiado entero se gasta en Rust: para repetir hay que
   * replanificar. Uno cortado o con fallos sí se puede reintentar. */
  const spent = useImportRun(s => s.summary !== null && !s.summary.cancelled && s.summary.failed === 0);
  const resetRun = useImportRun(s => s.reset);

  // La invalidez se deriva durante render; no espera al siguiente efecto.
  const matches = state?.items === items && state.destination === destination;
  const plan = matches && state?.status === "ready" ? state.plan : null;
  const currentPlan = useRef(plan);
  currentPlan.current = plan;
  const planning = destination === null || (items.length > 0 && (!matches || state?.status === "planning"));
  const conflicts = useMemo(() => plan?.entries.filter(e => e.status === "conflict") ?? [], [plan]);

  useEffect(() => {
    active.current = true;
    const requested = destinationRevision.current;
    void defaultDestination().then(dir => {
      if (active.current && requested === destinationRevision.current) setDestination(dir);
    }).catch(reason => { if (active.current) setError(toCvError(reason)); });
    return () => { active.current = false; revision.current++; };
  }, []);

  useEffect(() => {
    const version = ++revision.current;
    let live = true;
    setError(null);
    setResolutions({});
    setVerdicts({});
    inFlight.current = new Set();
    setVerifying(new Set());
    resetRun();
    if (destination === null || items.length === 0) {
      setState(null);
      return () => { live = false; };
    }
    setState({ items, destination, status: "planning", plan: null });
    void planImport(items.map(item => item.path), destination).then(next => {
      if (live && version === revision.current) {
        setState({ items, destination, status: "ready", plan: next });
      }
    }).catch(reason => {
      if (live && version === revision.current) {
        setState({ items, destination, status: "error", plan: null });
        setError(toCvError(reason));
      }
    });
    return () => { live = false; };
  }, [items, destination, resetRun, planRequest]);

  const changeDestination = useCallback(async () => {
    const request = ++destinationRevision.current;
    try {
      const next = await chooseFolder();
      if (!active.current || request !== destinationRevision.current || next === null) return;
      // Invalida también callbacks del mismo turno, antes del próximo render.
      currentPlan.current = null;
      revision.current++;
      setDestination(next);
      setPlanRequest(previous => previous + 1);
      // Elegir de nuevo la misma carpeta también solicita un plan nuevo.
      setState(null);
    } catch (reason) {
      if (active.current && request === destinationRevision.current) setError(toCvError(reason));
    }
  }, []);

  const verify = useCallback(async (id: string) => {
    const target = currentPlan.current;
    if (!target || inFlight.current.has(id) || useImportRun.getState().status === "running") return;
    const version = revision.current;
    inFlight.current.add(id);
    setVerifying(new Set(inFlight.current));
    try {
      const results = await verifyEntries(target.id, [id]);
      if (!active.current || version !== revision.current || currentPlan.current !== target) return;
      const found = results.find(result => result.id === id);
      if (!found) return;
      setVerdicts(previous => ({ ...previous, [id]: found }));
      if (found.identical) setResolutions(previous => ({ ...previous, [id]: "skip" }));
    } catch (reason) {
      if (active.current && version === revision.current && currentPlan.current === target) {
        setError(toCvError(reason));
      }
    } finally {
      if (active.current && version === revision.current) {
        inFlight.current.delete(id);
        setVerifying(new Set(inFlight.current));
      }
    }
  }, []);

  const resolve = useCallback((id: string, value: Resolution) => {
    if (currentPlan.current && !inFlight.current.size) {
      setResolutions(previous => ({ ...previous, [id]: value }));
    }
  }, []);
  const applyToAll = useCallback((value: Resolution) => {
    if (currentPlan.current && !inFlight.current.size) {
      setResolutions(Object.fromEntries(conflicts.map(entry => [entry.id, value])));
    }
  }, [conflicts]);
  const start = useCallback(() => {
    const target = currentPlan.current;
    if (target?.entries.length && !inFlight.current.size) {
      useImportRun.getState().start(target.id, resolutions);
    }
  }, [resolutions]);

  return { destination, plan, error, resolutions, verdicts, verifying, conflicts, planning,
    canStart: !!plan?.entries.length && !spent && verifying.size === 0 && runStatus !== "running",
    changeDestination, verify, resolve, applyToAll, start };
}
