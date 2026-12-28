import "./RailTiles.css";

import type { RailTab } from "../../types/rail";
import RailGlyph from "./RailGlyph";

/* La columna de iconos sobre el saliente; solo existe donde hay saliente.
 *
 * Sin icono "activo": en la referencia los cinco se distinguen por su
 * dibujo, no por un estado. Es adorno, el mando es la pestaña de al lado. */
export default function RailTiles({ tabs }: { tabs: RailTab<string>[] }) {
  return (
    <div className="tiles" aria-hidden="true">
      {tabs.map((tab) => (
        <span key={tab.id} className="tile">
          <RailGlyph id={tab.id} />
        </span>
      ))}
    </div>
  );
}
