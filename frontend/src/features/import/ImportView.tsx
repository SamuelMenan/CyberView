import { useCallback } from "react";
import "./ImportView.css";
import ImportDone from "./ImportDone";
import ImportFoot from "./ImportFoot";
import ImportOptions from "./ImportOptions";
import PlanList from "./PlanList";
import { ApplyToAll, PlanTotals } from "./PlanSummary";
import { useImportPlan } from "./useImportPlan";
import { useImportRun } from "../../store/importRun";
import { useLibrary } from "../../store/library";
import { useTargets } from "../../store/targets";
import { useUi } from "../../store/ui";
import { formatSize, STRINGS } from "../../strings";

const S = STRINGS.import;

export default function ImportView() {
  const all = useLibrary((s) => s.items);
  const chosen = useTargets();
  const onlyChosen = useUi((s) => s.importChosen);
  const items = onlyChosen ? chosen : all;
  const setView = useUi((s) => s.setView);
  const busy = useImportRun((s) => s.status === "running");
  const runError = useImportRun((s) => s.error);
  const summary = useImportRun((s) => s.summary);
  /* Solo si no quedó nada a medias: lo demás se enseña en la lista. */
  const safe = summary !== null && !summary.cancelled && summary.failed === 0 && summary.copied > 0;
  const failures = useImportRun((s) => s.failures);
  const { destination, changeDestination, plan, planning, progress, missing, canStart, start, ...decisions } = useImportPlan(items);
  const error = decisions.error ?? runError;
  const leave = useCallback(() => setView("library"), [setView]);

  return (
    <div className="import" aria-busy={planning || busy}>
      <div className="import-bar">
        <button type="button" className="cv-btn cv-out" onClick={leave} disabled={busy}>{S.back}</button>
        <h4 className="import-title">{S.title}{onlyChosen && ` · ${items.length} ${S.chosen}`}</h4>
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

      {plan !== null && !safe && <PlanTotals totals={plan.totals}><ImportOptions disabled={busy} /></PlanTotals>}
      {decisions.conflicts.length > 0 && !safe && <ApplyToAll onApply={decisions.applyToAll} disabled={busy} />}

      {plan !== null && safe ? (
        <ImportDone plan={plan} copied={summary.copied} />
      ) : plan !== null && plan.entries.length > 0 ? (
        <PlanList plan={plan} resolutions={decisions.resolutions} verdicts={decisions.verdicts}
          verifying={decisions.verifying} disabled={busy} onResolve={decisions.resolve} onVerify={decisions.verify} />
      ) : (
        /* Con un error arriba no se dice además que no hay nada. */
        <p className="import-empty">{planning ? S.planning : error === null && S.empty}</p>
      )}

      <ImportFoot finished={safe} folder={safe && plan !== null ? plan.entries.find(({ status }) => status !== "identicalDuplicate")?.destination : undefined} planning={progress} canStart={canStart} unresolved={decisions.conflicts.length > 0} onStart={start} onLeave={leave} />

      {failures.length > 0 && <p className="import-error">{S.failed}: {failures.join(", ")}</p>}
    </div>
  );
}
