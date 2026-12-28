import type { ReactNode } from "react";

import { formatSize, STRINGS } from "../../strings";
import type { ImportTotals } from "../../types/import";
import type { Resolution } from "../../types/importRun";
import { RESOLUTIONS } from "./ImportRow";

const S = STRINGS.import;

export function PlanTotals({ totals, children }: { totals: ImportTotals; children?: ReactNode }) {
  const rows: [string, string | number][] = [
    [S.newFiles, totals.new],
    [S.conflicts, totals.conflicts],
    [S.duplicates, totals.duplicates],
    ...(totals.skipped > 0 ? [[S.skipped, totals.skipped] as [string, number]] : []),
    [S.toCopy, formatSize(totals.bytes)],
  ];
  return (
    <div className="import-totals cv-well cv-in">
      {rows.flatMap(([label, value]) => [
        <span key={label} className="cv-well-key">{label}</span>,
        <span key={`${label}-value`} className="cv-well-val">{value}</span>,
      ])}
      {children}
    </div>
  );
}

export function ApplyToAll({ onApply, disabled }: { onApply: (value: Resolution) => void; disabled: boolean }) {
  return (
    <div className="import-applyall">
      <span className="cv-well-key">{S.applyAll}</span>
      {RESOLUTIONS.map(({ value, label }) => (
        <button key={value} type="button" className="cv-btn cv-out" onClick={() => onApply(value)} disabled={disabled}>
          {label}
        </button>
      ))}
    </div>
  );
}
