import "./RailTiles.css";
import type { RailTab } from "../../types/rail";
import RailGlyph from "./RailGlyph";
import RailMark from "./RailMark";
import { useRailRow } from "./railTouch";

interface Choice<T extends string> {
  active: T | null;
  onSelect: (id: T) => void;
}

/* La columna de iconos sobre el saliente; solo existe donde hay saliente.
 *
 * Cada icono es la otra mitad de su pestaña: se pulsa igual, y la marca de
 * los dos viaja a la vez. Fuera del tabulador y del lector de pantalla,
 * que ya tienen la pestaña de al lado. */
export default function RailTiles<T extends string>({ tabs, active, onSelect }: Choice<T> & { tabs: RailTab<T>[] }) {
  return (
    <div className="tiles" aria-hidden="true">
      {tabs.map((tab) => <Tile key={tab.id} tab={tab} active={active} onSelect={onSelect} />)}
      <RailMark index={tabs.findIndex((tab) => tab.id === active)} />
    </div>
  );
}

function Tile<T extends string>({ tab, active, onSelect }: Choice<T> & { tab: RailTab<T> }) {
  const touch = useRailRow(tab.id);
  return (
    <button type="button" className={`tile${tab.id === active ? " is-active" : ""}`} tabIndex={-1} title={tab.label}
      disabled={tab.disabled} {...touch} onClick={() => onSelect(tab.id)}>
      <RailGlyph id={tab.id} on={tab.id === active} />
    </button>
  );
}
