import { LAYOUTS, type Layout } from "../../services/settings";
import { useSettings } from "../../store/settings";
import { STRINGS } from "../../strings";

const S = STRINGS.import;

/** Cómo se reparten las carpetas, y si se relee cada copia. */
export default function ImportOptions({ disabled }: { disabled: boolean }) {
  const { layout, datedNames, verifyCopies, change } = useSettings();
  return (
    <div className="import-options">
      <label className="import-option">
        <select className="import-select cv-in" aria-label={S.folders} title={S.folders} value={layout} disabled={disabled}
          onChange={(event) => change({ layout: event.target.value as Layout })}>
          {LAYOUTS.map((value) => <option key={value} value={value}>{S.layouts[value]}</option>)}
        </select>
      </label>
      <label className="import-option" title={S.datedHint}>
        <input type="checkbox" className="import-check cv-in" checked={datedNames} disabled={disabled}
          onChange={(event) => change({ datedNames: event.target.checked })} />
        <span className="cv-well-key">{S.dated}</span>
      </label>
      <label className="import-option">
        <input type="checkbox" className="import-check cv-in" checked={verifyCopies} disabled={disabled}
          onChange={(event) => change({ verifyCopies: event.target.checked })} />
        <span className="cv-well-key">{S.check}</span>
      </label>
    </div>
  );
}
