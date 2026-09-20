/* Ejecutar un plan y seguir su avance.
 *
 * La vista pide "copia" y lee el estado; que por debajo haya cuatro
 * eventos y una suscripción filtrada no es asunto suyo. Mismo reparto
 * que `useScan`.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";

import { cancelImport, executeImport, subscribeToImport } from "../services/import";
import type { CvErrorPayload } from "../types/ipc";
import type { ImportSummary, Resolution } from "../types/importRun";

export type RunStatus = "idle" | "running" | "done";

export interface ImportRun {
  status: RunStatus;
  done: number;
  total: number;
  bytes: number;
  /** Nombres de archivo que fallaron, para el resumen. */
  failures: string[];
  summary: ImportSummary | null;
  start: (planId: string, resolutions: Record<string, Resolution>) => void;
  cancel: () => void;
}

export function useImportRun(onError: (error: CvErrorPayload) => void): ImportRun {
  const [status, setStatus] = useState<RunStatus>("idle");
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [bytes, setBytes] = useState(0);
  const [failures, setFailures] = useState<string[]>([]);
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  const unlisten = useRef<UnlistenFn | null>(null);
  const running = useRef<string | null>(null);

  const stopListening = useCallback(() => {
    unlisten.current?.();
    unlisten.current = null;
  }, []);

  /* Si la vista se desmonta a media copia, los oyentes seguirían vivos
   * escribiendo en un estado que ya nadie mira. La copia en sí sigue:
   * está en Rust y no depende de que haya una pantalla delante. */
  useEffect(() => stopListening, [stopListening]);

  const start = useCallback(
    (planId: string, resolutions: Record<string, Resolution>) => {
      if (running.current !== null) return;

      setStatus("running");
      setDone(0);
      setBytes(0);
      setFailures([]);
      setSummary(null);
      running.current = planId;

      /* Se escucha ANTES de arrancar, como en el escaneo: aquí el id ya
       * se conoce, así que no hace falta buffer, pero sí llegar a tiempo
       * — un plan de tres archivos termina en milisegundos. */
      void subscribeToImport(planId, {
        onProgress: ({ done: d, total: t, bytes: b }) => {
          setDone(d);
          setTotal(t);
          setBytes(b);
        },
        onError: ({ fileName }) => setFailures((prev) => prev.concat(fileName)),
        onFinished: ({ summary: result }) => {
          setSummary(result);
          setStatus("done");
          running.current = null;
          stopListening();
        },
      })
        .then((off) => {
          unlisten.current = off;
          return executeImport(planId, resolutions);
        })
        .catch((error: CvErrorPayload) => {
          stopListening();
          running.current = null;
          setStatus("idle");
          onError(error);
        });
    },
    [onError, stopListening],
  );

  const cancel = useCallback(() => {
    const planId = running.current;
    if (planId === null) return;
    void cancelImport(planId).catch((error: CvErrorPayload) => onError(error));
  }, [onError]);

  return { status, done, total, bytes, failures, summary, start, cancel };
}
