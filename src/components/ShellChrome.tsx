import "./ShellChrome.css";

import ShellMenu, { type ShellMenuActions } from "./ShellMenu";
import type { WindowMode } from "../hooks/useWindowMode";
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

/* Dos botones a tamaño mínimo y tres a tamaño completo, y no es una
 * inconsistencia: es lo que dicen las dos referencias.
 *
 * `referenciafinal copy.jpg` enseña exactamente dos —minimizar y
 * cerrar— y `SPEC.md` §6 lo dice con todas las letras: "the window
 * buttons at the top right: minimise and close, **and no more**". La
 * banda alta del mínimo es un canto en platillo con sitio para poco, y
 * ese poco está contado.
 *
 * Maximizar no desaparece: a tamaño mínimo vive en el menú del orbe, que
 * es donde vive todo lo demás en ese modo. A tamaño completo sí está el
 * botón, porque la referencia WMP9 lleva los tres y porque ahí la franja
 * de título tiene sitio de sobra. */
function WindowButtons({ maximize = false }: { maximize?: boolean }) {
  return (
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
      {maximize && (
        <button
          className="win-btn is-max"
          type="button"
          title={STRINGS.window.maximize}
          aria-label={STRINGS.window.maximize}
          onClick={() => void toggleMaximizeWindow()}
        >
          <i className="win-glyph">&#9633;</i>
        </button>
      )}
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
  );
}

export default function ShellChrome({
  menu,
  hasMedia,
  mode,
}: {
  menu: ShellMenuActions;
  hasMedia: boolean;
  mode: WindowMode;
}) {
  /* A tamaño mínimo no hay ni franja de título ni barra de menús: el
   * canto superior baja en platillo justo donde irían, así que no es
   * cuestión de estilo — una franja ahí la recorta la silueta. Los
   * botones de ventana sí están, flotando sobre el canto como en la
   * referencia. */
  if (mode === "min") {
    return (
      <div className="shell-winbtns">
        <WindowButtons />
      </div>
    );
  }

  return (
    <>
      <div
        className="shell-title"
        data-tauri-drag-region
        onDoubleClick={() => void toggleMaximizeWindow()}
      >
        <span className="shell-icon" aria-hidden="true" />
        <span className="shell-name">{STRINGS.app.name}</span>

        <WindowButtons maximize />
      </div>

      {/* Banda propia. Compartirla con cualquier otra cosa es lo que
          rompe la lectura de aplicación clásica. */}
      <div className="shell-menubar">
        <ShellMenu actions={menu} hasMedia={hasMedia} />
      </div>
    </>
  );
}
