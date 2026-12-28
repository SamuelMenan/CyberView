import "./LibraryRail.css";

import type { RailTab } from "../../types/rail";
import RailCameraInfo from "./RailCameraInfo";
import RailGlyph from "./RailGlyph";
import RailMark from "./RailMark";

/* El riel: las pestañas de la biblioteca y la cámara conectada.
 *
 * Presentación pura: recibe las pestañas y avisa de cuál se eligió. */
export default function LibraryRail<T extends string>({ tabs, active, onSelect, icons }: {
  tabs: RailTab<T>[];
  /** `null` cuando no hay ninguna: la pantalla de origen no es una pestaña. */
  active: T | null;
  onSelect: (id: T) => void;
  /** El icono dentro de la fila, donde no hay columna de iconos al lado. */
  icons: boolean;
}) {
  return (
    <nav className="rail">
      <RailMark index={tabs.findIndex((tab) => tab.id === active)} />
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          className={`rail-tab${tab.id === active ? " is-active" : ""}`}
          aria-current={tab.id === active ? "page" : undefined}
          /* Apagada, no escondida: que exista dice qué va a poder hacerse. */
          disabled={tab.disabled}
          onClick={() => onSelect(tab.id)}
        >
          {icons && (
            <span className="rail-icon" aria-hidden="true">
              <RailGlyph id={tab.id} />
            </span>
          )}
          {tab.label}
        </button>
      ))}
      <RailCameraInfo />
    </nav>
  );
}
