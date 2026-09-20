import "./ShellChrome.css";

import ShellMenu, { type ShellMenuActions } from "./ShellMenu";
import { closeWindow, minimizeWindow, toggleMaximizeWindow } from "../services/window";
import { STRINGS } from "../strings";

/* ═══════════════════════════════════════════════════════════════════════
 * ShellChrome — las dos primeras bandas de la carcasa.
 *
 * El orden importa más que el aspecto. En la referencia (WMP9) el
 * programa se apila en tres capas, y meterlas en el orden equivocado es
 * lo que hace que deje de parecerse:
 *
 *   1. franja de título — nombre a la izquierda, botones de ventana a la
 *      derecha, y toda ella zona de arrastre;
 *   2. barra de menús — en banda PROPIA, justo debajo;
 *   3. la aplicación — el orbe, el saliente y el riel, el escenario.
 *
 * Aquí viven la 1 y la 2. El orbe **no** está aquí: pertenece a la banda
 * 3, como en la referencia. Antes lo tenía en esta banda compartiendo
 * sitio con el menú, y era justo el error.
 *
 * La franja de título la dibujamos nosotros: la ventana sigue siendo
 * `decorations: false`, así que Windows no pone ninguna. Minimizar,
 * cerrar y mover solo existen porque están aquí.
 *
 * Maximizar no tiene botón: doble clic en la franja, como en la
 * referencia.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function ShellChrome({
  menu,
  hasMedia,
}: {
  menu: ShellMenuActions;
  hasMedia: boolean;
}) {
  return (
    <>
      <div
        className="shell-title"
        data-tauri-drag-region
        onDoubleClick={() => void toggleMaximizeWindow()}
      >
        <span className="shell-icon" aria-hidden="true" />
        <span className="shell-name">{STRINGS.app.name}</span>

        <span className="win">
          <button
            className="win-btn is-min"
            type="button"
            title={STRINGS.window.minimize}
            aria-label={STRINGS.window.minimize}
            onClick={() => void minimizeWindow()}
          >
            <i className="win-glyph">&minus;</i>
          </button>
          {/* La referencia de tamaño mínimo solo trae minimizar y cerrar,
              y el doble clic en la franja bastaba. Pero un botón que no
              está no se descubre: nadie hace doble clic en una franja que
              no parece una barra de título. Así que existe. */}
          <button
            className="win-btn is-max"
            type="button"
            title={STRINGS.window.maximize}
            aria-label={STRINGS.window.maximize}
            onClick={() => void toggleMaximizeWindow()}
          >
            <i className="win-glyph">&#9633;</i>
          </button>
          <button
            className="win-btn is-close"
            type="button"
            title={STRINGS.window.close}
            aria-label={STRINGS.window.close}
            onClick={() => void closeWindow()}
          >
            <i className="win-glyph">&times;</i>
          </button>
        </span>
      </div>

      {/* Banda propia. Compartirla con cualquier otra cosa es lo que
          rompe la lectura de aplicación clásica. */}
      <div className="shell-menubar">
        <ShellMenu actions={menu} hasMedia={hasMedia} />
      </div>
    </>
  );
}
