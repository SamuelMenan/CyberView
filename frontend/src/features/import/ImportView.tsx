import { useCallback } from "react";
import "./ImportView.css";
import ImportFoot from "./ImportFoot";
import PlanList from "./PlanList";
import { ApplyToAll, PlanTotals } from "./PlanSummary";
import { useImportPlan } from "./useImportPlan";
import { useImportRun } from "../../store/importRun";
import { useLibrary } from "../../store/library";
import { useUi } from "../../store/ui";
import { formatSize, STRINGS } from "../../strings";

const S = STRINGS.import;

export default function ImportView() {
  const items = useLibrary((s) => s.items);
  const setView = useUi((s) => s.setView);
  const busy = useImportRun((s) => s.status === "running");
  const runError = useImportRun((s) => s.error);
  const failures = useImportRun((s) => s.failures);
  const { destination, changeDestination, plan, planning, progress, missing, canStart, start, ...decisions } = useImportPlan(items);
  const error = decisions.error ?? runError;
  const leave = useCallback(() => setView("library"), [setView]);

  return (
    <div className="import" aria-busy={planning || busy}>
      <div className="import-bar">
        <button type="button" className="cv-btn cv-out" onClick={leave} disabled={busy}>{S.back}</button>
        <h4 className="import-title">{S.title}</h4>
      </div>

      <div className="import-dest">
        <span className="cv-well-key">{S.destination}</span>
        <span className="import-path">{destination ?? "—"}</span>
        <button type="button" className="cv-btn cv-out" onClick={() => void changeDestination()} disabled={busy}>{S.change}</button>
      </div>

      {error !== null && <p className="cv-err" role="alert">{error.message}</p>}
      {missing !== null && (
        <p className="cv-err" role="alert">
          {S.noSpace} · {S.needed} {formatSize(missing.needed)} · {S.free} {formatSize(missing.free)}
        </p>
      )}

      {plan !== null && <PlanTotals totals={plan.totals} />}
      {decisions.conflicts.length > 0 && <ApplyToAll onApply={decisions.applyToAll} disabled={busy} />}

      {plan !== null && plan.entries.length > 0 ? (
        <PlanList plan={plan} resolutions={decisions.resolutions} verdicts={decisions.verdicts}
          verifying={decisions.verifying} disabled={busy} onResolve={decisions.resolve} onVerify={decisions.verify} />
      ) : (
        /* Con un error arriba no se dice además que no hay nada. */
        <p className="import-empty">{planning ? S.planning : error === null && S.empty}</p>
      )}

      <ImportFoot planning={progress} canStart={canStart} unresolved={decisions.conflicts.length > 0} onStart={start} onLeave={leave} />

      {failures.length > 0 && <p className="import-error">{S.failed}: {failures.join(", ")}</p>}
    </div>
  );
}
