import "./ShellChrome.css";

import ShellMenu, { type ShellMenuActions } from "./ShellMenu";
import type { WindowMode } from "../hooks/useWindowMode";
import {
  closeWindow,
  minimizeWindow,
  restoreWindow,
  toggleMaximizeWindow,
} from "../services/window";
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

/* Los mismos tres botones en los dos modos: lo que cambia es dónde
 * viven, no cuáles son.
 *
 * Esto llegó a tener dos a tamaño mínimo, porque es lo que enseña
 * `referenciafinal copy.jpg` y lo que decía `SPEC.md` §6 —"minimise and
 * close, and no more"—, con maximizar relegado al menú del orbe. Duró lo
 * que tardó en usarse: sin botón, quien no abra ese menú se queda
 * encerrado en la skin, y dos juegos distintos de botones según el modo
 * es una inconsistencia que se paga en cada cambio.
 *
 * Se revirtió a propósito y `SPEC.md` §6 lo recoge. Es de las pocas
 * veces que este proyecto se aparta de la referencia, y el motivo no es
 * estético: la captura enseña un estado, no explica cómo se sale de él. */
const windowButtons = (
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
);

export default function ShellChrome({
  menu,
  hasMedia,
  hasCard,
  mode,
}: {
  menu: ShellMenuActions;
  hasMedia: boolean;
  hasCard: boolean;
  mode: WindowMode;
}) {
  /* A tamaño mínimo no hay ni franja de título ni barra de menús: el
   * canto superior baja en platillo justo donde irían, así que no es
   * cuestión de estilo — una franja ahí la recorta la silueta. Los
   * botones de ventana sí están, flotando sobre el canto como en la
   * referencia. */
  if (mode === "min") {
    return <div className="shell-winbtns">{windowButtons}</div>;
  }

  return (
    <>
      {/* `restoreWindow` y no un toggle: esta franja solo existe a tamaño
          completo, así que el doble clic aquí solo puede ir en una
          dirección. Y además la inmuniza contra el doble clic propio de
          `data-tauri-drag-region`, que alterna por su cuenta — dos
          alternancias seguidas se anulan; dos órdenes con dirección, no.
          El botón de al lado sí alterna, porque ahí no hay drag region. */}
      <div
        className="shell-title"
        data-tauri-drag-region
        onDoubleClick={() => void restoreWindow()}
      >
        <span className="shell-icon" aria-hidden="true" />
        <span className="shell-name">{STRINGS.app.name}</span>

        {windowButtons}
      </div>

      {/* Banda propia. Compartirla con cualquier otra cosa es lo que
          rompe la lectura de aplicación clásica. */}
      <div className="shell-menubar">
        <ShellMenu actions={menu} hasMedia={hasMedia} hasCard={hasCard} />
      </div>
    </>
  );
}
