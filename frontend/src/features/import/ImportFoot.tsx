/* El pie de la importación. Escucha el avance él solo, para que cada
 * archivo copiado no repinte la lista. */

import { showInFolder } from "../../services/files";
import { useImportRun } from "../../store/importRun";
import { useNotice } from "../../store/notice";
import { formatDuration, formatSize, STRINGS } from "../../strings";
import Rolling from "../../ui/Rolling";
import Slider from "../../ui/Slider";
import type { PlanProgress } from "./usePlan";

const S = STRINGS.import;

export default function ImportFoot({ finished, folder, planning, canStart, unresolved, onStart, onLeave }: {
  /** Todo copiado: ya solo queda irse. */
  finished: boolean;
  /** Un archivo ya copiado: el Explorador se abre donde está. */
  folder?: string;
  /** Cuánto lleva el plan, si está tardando. */
  planning: PlanProgress | null;
  canStart: boolean;
  /** Quedan conflictos sin decidir, y se van a saltar. */
  unresolved: boolean;
  onStart: () => void;
  onLeave: () => void;
}) {
  const running = useImportRun((s) => s.status === "running");
  const cancel = useImportRun((s) => s.cancel);
  return (
    <div className="import-foot">
      {running ? <Copying onCancel={cancel} />
        : finished ? <>
            <button type="button" className="cv-btn cv-out" onClick={onLeave}>{S.finish}</button>
            {folder !== undefined && <button type="button" className="cv-btn cv-out"
              onClick={() => void showInFolder(folder).catch(useNotice.getState().report)}>{S.openFolder}</button>}
          </>
        : planning ? <Working label={S.reading} {...planning} onCancel={onLeave} />
          : <button type="button" className="cv-btn cv-out" onClick={onStart} disabled={!canStart}>{S.start}</button>}
      {!running && <Outcome unresolved={unresolved} />}
    </div>
  );
}

function Copying({ onCancel }: { onCancel: () => void }) {
  const done = useImportRun((s) => s.done);
  const total = useImportRun((s) => s.total);
  const bytes = useImportRun((s) => s.bytes);
  const fraction = useImportRun((s) => s.fraction);
  const left = useImportRun((s) => s.left);
  const detail = ` · ${formatSize(bytes)}${left === null ? "" : ` · ${formatDuration(left)} ${S.left}`}`;
  return <Working label={S.copying} done={done} total={total} fraction={fraction} detail={detail} onCancel={onCancel} />;
}

function Working({ label, done, total, fraction = total === 0 ? 0 : done / total, detail = "", onCancel }: PlanProgress & {
  label: string; fraction?: number; detail?: string; onCancel: () => void;
}) {
  return (
    <>
      <button type="button" className="cv-btn cv-out" onClick={onCancel}>{S.cancel}</button>
      <Slider value={fraction} label={label} />
      <span className="import-status is-running">{label} <Rolling value={done} />/{total}{detail}</span>
    </>
  );
}

function Outcome({ unresolved }: { unresolved: boolean }) {
  const summary = useImportRun((s) => s.summary);
  if (summary === null) return unresolved && <span className="import-note">{S.unresolved}</span>;
  return (
    <span className="import-status">
      {summary.cancelled ? S.stopped : S.done} · {S.copied} {summary.copied} · {S.omitted} {summary.skipped}
      {summary.failed > 0 && ` · ${S.failed} ${summary.failed}`}
    </span>
  );
}
