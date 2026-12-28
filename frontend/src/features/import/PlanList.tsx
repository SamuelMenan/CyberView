import { memo, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { ImportPlan, Verification } from "../../types/import";
import type { Resolution } from "../../types/importRun";
import { fadeRunway } from "../../ui/fadeEdges";
import { du } from "../../utils/metrics";
import ImportRow from "./ImportRow";
import type { Resolutions } from "./useDecisions";

const ROW_DU = 20;

/** Solo se montan las filas que se ven: con 4.000 archivos, montarlas todas
 * congelaba la pantalla en cada avance de la copia. */
function PlanList({ plan, resolutions, verdicts, verifying, disabled, onResolve, onVerify }: {
  plan: ImportPlan;
  resolutions: Resolutions;
  verdicts: Record<string, Verification>;
  verifying: string | null;
  disabled: boolean;
  onResolve: (id: string, value: Resolution) => void;
  onVerify: (id: string) => Promise<void>;
}) {
  const [element, scrollRef] = useState<HTMLDivElement | null>(null);
  const rows = useVirtualizer({
    count: plan.entries.length,
    getScrollElement: () => element,
    getItemKey: (index) => plan.entries[index].id,
    estimateSize: () => ROW_DU * du(1),
    overscan: 8,
  });
  return (
    <div className="import-list cv-edges">
      <div className="import-scroll" ref={scrollRef}>
      <div className="import-runway" ref={fadeRunway} style={{ height: rows.getTotalSize() }}>
        {rows.getVirtualItems().map(({ key, index, start }) => {
          const entry = plan.entries[index];
          return (
            <div key={key} ref={rows.measureElement} data-index={index} className="import-slot" style={{ transform: `translateY(${start}px)` }}>
              <ImportRow
                entry={entry}
                root={plan.destinationRoot}
                resolution={resolutions[entry.id]}
                onResolve={onResolve}
                onVerify={onVerify}
                verdict={verdicts[entry.id]}
                verifying={verifying === entry.id}
                disabled={disabled || verifying !== null}
              />
            </div>
          );
        })}
      </div>
      </div>
    </div>
  );
}

export default memo(PlanList);
