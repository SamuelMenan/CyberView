import { useCallback, useEffect, useMemo, useState } from "react";

import "./ImportView.css";

import { chooseFolder } from "../services/dialog";
import { defaultDestination, planImport, verifyEntries } from "../services/import";
import { useImportRun } from "../store/importRun";
import { useLibrary } from "../store/library";
import { useUi } from "../store/ui";
import { formatSize, STRINGS } from "../strings";
import type { CvErrorPayload } from "../types/ipc";
import type { ImportEntry, ImportPlan, ImportStatus, Verification } from "../types/import";
import type { Resolution } from "../types/importRun";

/* Lo que va a pasar, y la decisión sobre cada conflicto.
 *
 * `PLAN.md` §10 llama "diálogo" a la resolución de conflictos, pero
 * describe una tabla: nombre, tamaño y fecha de los dos lados, tres
 * opciones por fila y "aplicar a todos". Con 40 conflictos eso no cabe
 * en un modal sin empeorarlo — un modal con scroll interno es una
 * pantalla peor, y encima tapa el plan que se está juzgando.
 *
 * Así que se resuelve EN la fila. La vista ya lista cada archivo con su
 * destino y su estado; añadir ahí el control es lo que hace que el
 * usuario decida sobre lo que tiene delante. Radix entrará cuando haga
 * falta un modal de verdad (el orbe, Settings), no para esto.
 */

const RESOLUTIONS: { value: Resolution; label: string }[] = [
  { value: "skip", label: STRINGS.import.skip },
  { value: "replace", label: STRINGS.import.replace },
  { value: "keepBoth", label: STRINGS.import.keepBoth },
];

function statusLabel(status: ImportStatus): string {
  switch (status) {
    case "new":
      return STRINGS.import.statusNew;
    case "conflict":
      return STRINGS.import.statusConflict;
    case "identicalDuplicate":
      return STRINGS.import.statusDuplicate;
  }
}

/** La ruta sin la raíz común, que se repite en todas las filas. */
function relativeTo(root: string, destination: string): string {
  return destination.startsWith(root) ? destination.slice(root.length + 1) : destination;
}

function Row({
  entry,
  root,
  resolution,
  onResolve,
  onVerify,
  verdict,
  verifying,
  disabled,
}: {
  entry: ImportEntry;
  root: string;
  resolution: Resolution | undefined;
  onResolve: (id: string, value: Resolution) => void;
  onVerify: (id: string) => void;
  verdict: Verification | undefined;
  verifying: boolean;
  disabled: boolean;
}) {
  const needsChoice = entry.status === "conflict";

  return (
    <div className={`plan-row is-${entry.status}`}>
      <span className="plan-name">{entry.fileName}</span>
      <span className="plan-dest">{relativeTo(root, entry.destination)}</span>
      <span className="plan-size">{formatSize(entry.size)}</span>

      {needsChoice ? (
        <span className="plan-choice">
          {RESOLUTIONS.map((option) => (
            <label key={option.value} className="plan-opt">
              <input
                type="radio"
                className="cv-radio"
                name={`res-${entry.id}`}
                value={option.value}
                /* Sin elegir, la fila queda en SKIP: es lo que hará Rust
                 * si no se manda resolución, así que la pantalla no debe
                 * enseñar otra cosa. */
                checked={(resolution ?? "skip") === option.value}
                disabled={disabled}
                onChange={() => onResolve(entry.id, option.value)}
              />
              {option.label}
            </label>
          ))}

          {/* El nivel 3, a petición. Aquí el nivel 2 ya se ha rendido:
              el tamaño coincide y el mtime no, que es lo que deja una
              copia hecha por otro programa. Mirar el contenido es la
              única forma de salir de la duda, y cuesta, así que lo pide
              quien está mirando esta fila. */}
          {verdict === undefined ? (
            <button
              type="button"
              className="cv-btn cv-out plan-verify"
              disabled={disabled || verifying}
              onClick={() => onVerify(entry.id)}
            >
              {verifying ? STRINGS.import.verifying : STRINGS.import.verify}
            </button>
          ) : (
            <span className={verdict.identical ? "plan-verdict is-same" : "plan-verdict"}>
              {verdict.identical
                ? verdict.sampled
                  ? STRINGS.import.sameQuick
                  : STRINGS.import.same
                : STRINGS.import.different}
            </span>
          )}
        </span>
      ) : (
        <span className="plan-status">{statusLabel(entry.status)}</span>
      )}
    </div>
  );
}

export default function ImportView() {
  const items = useLibrary((s) => s.items);
  const setView = useUi((s) => s.setView);

  const [destination, setDestination] = useState<string | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [error, setError] = useState<CvErrorPayload | null>(null);
  const [resolutions, setResolutions] = useState<Record<string, Resolution>>({});

  /* Los veredictos del nivel 3, por id, y cuáles se están mirando.
   *
   * Estado de pantalla y no del store: no sobrevive a salir de aquí a
   * propósito, porque el plan tampoco — al volver se recalcula, y un
   * veredicto sobre un plan viejo hablaría de otros archivos. */
  const [verdicts, setVerdicts] = useState<Record<string, Verification>>({});
  const [verifying, setVerifying] = useState<Set<string>>(new Set());

  /* El avance vive en el store y no aquí: la copia sigue aunque se salga
   * de esta pantalla, y la franja de estado del chasis tiene que poder
   * leerlo. Ver `store/importRun.ts`. */
  const run = useImportRun();

  useEffect(() => {
    let current = true;
    defaultDestination()
      .then((dir) => {
        if (current) setDestination(dir);
      })
      .catch((rejection: CvErrorPayload) => {
        if (current) setError(rejection);
      });

    return () => {
      current = false;
    };
  }, []);

  /* Cada cambio de destino recalcula. Es barato —no escribe nada— y
   * evita que el plan en pantalla describa otra carpeta. Las
   * resoluciones se olvidan a propósito: son de ESE plan, y mantenerlas
   * aplicaría a un conflicto decisiones tomadas sobre otro. */
  useEffect(() => {
    if (destination === null || items.length === 0) return;

    let current = true;
    setError(null);
    setResolutions({});
    /* El resumen de la copia anterior no describe este plan. */
    run.reset();

    planImport(
      items.map((item) => item.path),
      destination,
    )
      .then((next) => {
        if (current) setPlan(next);
      })
      .catch((rejection: CvErrorPayload) => {
        if (current) {
          setPlan(null);
          setError(rejection);
        }
      });

    return () => {
      current = false;
    };
    /* `run.reset` es estable: zustand no la recrea. Se lista porque la
     * regla de dependencias lo pide, no porque cambie. */
  }, [destination, items, run.reset]);

  const conflicts = useMemo(
    () => plan?.entries.filter((entry) => entry.status === "conflict") ?? [],
    [plan],
  );

  const verify = useCallback(
    (id: string) => {
      if (plan === null) return;

      setVerifying((prev) => new Set(prev).add(id));

      void verifyEntries(plan.id, [id])
        .then((results) => {
          const found = results.find((r) => r.id === id);
          if (found === undefined) return;

          setVerdicts((prev) => ({ ...prev, [id]: found }));

          /* Idénticos: se preselecciona SKIP, que es lo que hace el nivel
           * 2 cuando puede decidir solo. Copiar otra vez lo que ya está
           * no es lo que nadie quiere, y dejar la fila sin tocar
           * obligaría a elegir a mano lo obvio. Se preselecciona, no se
           * impone: el usuario puede cambiarlo. */
          if (found.identical) {
            setResolutions((prev) => ({ ...prev, [id]: "skip" }));
          }
        })
        .catch((rejection: CvErrorPayload) => setError(rejection))
        .finally(() =>
          setVerifying((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          }),
        );
    },
    [plan],
  );

  const resolve = useCallback((id: string, value: Resolution) => {
    setResolutions((prev) => ({ ...prev, [id]: value }));
  }, []);

  const applyToAll = useCallback(
    (value: Resolution) => {
      setResolutions(Object.fromEntries(conflicts.map((entry) => [entry.id, value])));
    },
    [conflicts],
  );

  const changeDestination = useCallback(() => {
    void chooseFolder()
      .then((folder) => {
        if (folder !== null) setDestination(folder);
      })
      .catch((rejection: CvErrorPayload) => setError(rejection));
  }, []);

  const busy = run.status === "running";
  const totals = plan?.totals;

  return (
    <div className="import">
      <div className="import-bar">
        <button
          type="button"
          className="cv-btn cv-out"
          onClick={() => setView("library")}
          disabled={busy}
        >
          {STRINGS.import.back}
        </button>
        <h4 className="import-title">{STRINGS.import.title}</h4>
      </div>

      <div className="import-dest">
        <span className="cv-well-key">{STRINGS.import.destination}</span>
        <span className="import-path">{destination ?? "—"}</span>
        <button
          type="button"
          className="cv-btn cv-out"
          onClick={changeDestination}
          disabled={busy}
        >
          {STRINGS.import.change}
        </button>
      </div>

      {/* Los dos errores se enseñan en el mismo sitio: para el usuario no
          hay diferencia entre "no se pudo calcular el plan" y "no se pudo
          copiar", y dos huecos distintos para lo mismo solo hacen que uno
          de los dos no se mire nunca. */}
      {(error ?? run.error) !== null && (
        <p className="import-error" role="alert">
          {(error ?? run.error)?.message}
        </p>
      )}

      {totals !== undefined && (
        <div className="import-totals cv-well cv-in">
          <span className="cv-well-key">{STRINGS.import.newFiles}</span>
          <span className="cv-well-val">{totals.new}</span>

          <span className="cv-well-key">{STRINGS.import.conflicts}</span>
          <span className="cv-well-val">{totals.conflicts}</span>

          <span className="cv-well-key">{STRINGS.import.duplicates}</span>
          <span className="cv-well-val">{totals.duplicates}</span>

          {totals.skipped > 0 && (
            <>
              <span className="cv-well-key">{STRINGS.import.skipped}</span>
              <span className="cv-well-val">{totals.skipped}</span>
            </>
          )}

          <span className="cv-well-key">{STRINGS.import.toCopy}</span>
          <span className="cv-well-val">{formatSize(totals.bytes)}</span>
        </div>
      )}

      {conflicts.length > 0 && (
        <div className="import-applyall">
          <span className="cv-well-key">{STRINGS.import.applyAll}</span>
          {RESOLUTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className="cv-btn cv-out"
              onClick={() => applyToAll(option.value)}
              disabled={busy}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}

      {plan !== null && plan.entries.length > 0 ? (
        <div className="import-list">
          {plan.entries.map((entry) => (
            <Row
              key={entry.id}
              entry={entry}
              root={plan.destinationRoot}
              resolution={resolutions[entry.id]}
              onResolve={resolve}
              onVerify={verify}
              verdict={verdicts[entry.id]}
              verifying={verifying.has(entry.id)}
              disabled={busy}
            />
          ))}
        </div>
      ) : (
        <p className="import-empty">{STRINGS.import.empty}</p>
      )}

      <div className="import-foot">
        {busy ? (
          <>
            <button type="button" className="cv-btn cv-out" onClick={run.cancel}>
              {STRINGS.import.cancel}
            </button>
            {/* La barra existía en el sistema visual desde la sesión 4 y
                la copia no la enseñaba: `useImportRun` ya traía `done`,
                `total` y `bytes`, y lo único que se veía era "3/40" en
                texto. Copiar 400 archivos sin barra deja al usuario
                mirando un número que sube.

                La fracción es de ARCHIVOS y no de bytes: Rust cuenta los
                dos, pero el total en bytes es el planeado y el copiado
                real difiere en cuanto un conflicto se salta, así que la
                barra retrocedería. El tamaño va al lado, como lectura. */}
            <div className="cv-progress cv-in">
              <div
                className="cv-progress-fill"
                style={{ width: `${run.total === 0 ? 0 : Math.round((run.done / run.total) * 100)}%` }}
              />
            </div>
            <span className="import-status is-running">
              {STRINGS.import.copying} {run.done}/{run.total} · {formatSize(run.bytes)}
            </span>
          </>
        ) : (
          <button
            type="button"
            className="cv-btn cv-out"
            onClick={() => plan !== null && run.start(plan.id, resolutions)}
            disabled={plan === null || plan.entries.length === 0}
          >
            {STRINGS.import.start}
          </button>
        )}

        {/* Se dice antes de copiar, no después: un conflicto sin tocar se
            salta, y eso tiene que saberse mientras aún se puede cambiar. */}
        {!busy && conflicts.length > 0 && run.summary === null && (
          <span className="import-note">{STRINGS.import.unresolved}</span>
        )}

        {run.summary !== null && (
          <span className="import-status">
            {run.summary.cancelled ? STRINGS.import.stopped : STRINGS.import.done} ·{" "}
            {STRINGS.import.copied} {run.summary.copied} · {STRINGS.import.skipped}{" "}
            {run.summary.skipped}
            {run.summary.failed > 0 && ` · ${STRINGS.import.failed} ${run.summary.failed}`}
          </span>
        )}
      </div>

      {run.failures.length > 0 && (
        <p className="import-error">
          {STRINGS.import.failed}: {run.failures.join(", ")}
        </p>
      )}
    </div>
  );
}
