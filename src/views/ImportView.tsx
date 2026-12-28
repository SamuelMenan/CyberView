import "./ImportView.css";
import ImportRow, { RESOLUTIONS } from "../features/import/ImportRow";
import { useImportPlan } from "../features/import/useImportPlan";
import { useImportRun } from "../store/importRun";
import { useLibrary } from "../store/library";
import { useUi } from "../store/ui";
import { formatSize, STRINGS } from "../strings";

export default function ImportView() {
  const items = useLibrary(s => s.items);
  const setView = useUi(s => s.setView);
  const run = useImportRun();
  const { destination, plan, error, resolutions, verdicts, verifying,
    conflicts, planning, canStart, changeDestination, verify, resolve, applyToAll, start,
  } = useImportPlan(items);
  const busy = run.status === "running";
  const totals = plan?.totals;

  return (
    <div className="import" aria-busy={planning || busy}>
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
            <ImportRow
              key={entry.id}
              entry={entry}
              root={plan.destinationRoot}
              resolution={resolutions[entry.id]}
              onResolve={resolve}
              onVerify={verify}
              verdict={verdicts[entry.id]}
              verifying={verifying.has(entry.id)}
              disabled={busy || verifying.size > 0}
            />
          ))}
        </div>
      ) : (
        <p className="import-empty">{planning ? STRINGS.import.planning : STRINGS.import.empty}</p>
      )}

      <div className="import-foot">
        {busy ? (
          <>
            <button type="button" className="cv-btn cv-out" onClick={run.cancel}>
              {STRINGS.import.cancel}
            </button>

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
            onClick={start}
            disabled={!canStart}
          >
            {STRINGS.import.start}
          </button>
        )}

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
