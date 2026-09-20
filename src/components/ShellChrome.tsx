import "./ShellChrome.css";

import ShellMenu, { type ShellMenuActions } from "./ShellMenu";
import { closeWindow, minimizeWindow, toggleMaximizeWindow } from "../services/window";
import { STRINGS } from "../strings";

/* ═══════════════════════════════════════════════════════════════════════
 * ShellChrome — la banda superior de la carcasa.
 *
 * **No es una barra de título.** La referencia no tiene ninguna: el canto
 * superior es una curva continua que baja en platillo sobre el escenario
 * y vuelve a subir en el hombro derecho, y estas piezas flotan sobre
 * ella. Lo único que vive aquí es el orbe y los dos botones de ventana.
 *
 * Es también la zona de arrastre. Con `decorations: false` no hay marco
 * de sistema por debajo, así que minimizar, cerrar y mover la ventana
 * **solo existen si los ponemos nosotros**.
 *
 * Maximizar no tiene botón: se resuelve con doble clic en la banda, como
 * en la referencia. Un tercer botón rompería la simetría del hombro.
 *
 * La barra de menús vive aquí, a la derecha del orbe. En WMP9 va sobre
 * una barra de título del sistema; aquí no hay ninguna, así que comparte
 * banda con el orbe y los botones de ventana.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function ShellChrome({
  menu,
  hasMedia,
}: {
  menu: ShellMenuActions;
  hasMedia: boolean;
}) {
  return (
    <div
      className="shell-top"
      data-tauri-drag-region
      onDoubleClick={() => void toggleMaximizeWindow()}
    >
      {/* El orbe sigue siendo la identidad de la esquina, en WMP8 y en
          WMP9. Todavía no despliega nada —eso lo hace ya la barra— así
          que va como `span` y no como `button`: algo que parece pulsable
          y no hace nada es peor que algo que no lo parece. */}
      <span className="orb" aria-hidden="true" />

      {/* La zona de arrastre no debe tragarse los clics del menú. */}
      <div className="shell-menu" data-tauri-drag-region={undefined}>
        <ShellMenu actions={menu} hasMedia={hasMedia} />
      </div>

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
  );
}
