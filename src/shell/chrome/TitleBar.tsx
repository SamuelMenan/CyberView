import "./TitleBar.css";

import { restoreWindow } from "../../services/window";
import { STRINGS } from "../../strings";

/* La franja de título, que Windows no pone porque la ventana no tiene
 * marco. Toda ella arrastra la ventana.
 *
 * El doble clic manda `restore` y no un cambio alterno: la zona de
 * arrastre de Tauri trae su propio doble clic, y dos cambios alternos
 * seguidos se anulan. */
export default function TitleBar() {
  return (
    <div className="title-bar" data-tauri-drag-region onDoubleClick={() => void restoreWindow()}>
      <span className="title-icon" aria-hidden="true" />
      <span className="title-name">{STRINGS.app.name}</span>
    </div>
  );
}
