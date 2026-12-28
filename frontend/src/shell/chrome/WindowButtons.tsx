import "./WindowButtons.css";

import { closeWindow, minimizeWindow } from "../../services/window";
import { useWindow } from "../../store/window";
import { STRINGS } from "../../strings";

/* Los mismos tres en los dos modos: lo que cambia es dónde están.
 *
 * La referencia de la ventana pequeña enseña solo dos, sin maximizar. Se
 * apartó a propósito (`SPEC.md` §6): sin ese botón, quien no abra el menú
 * del orbe se queda encerrado en la ventana pequeña. */
function toggleSize() {
  const { mode, enterFull, enterMin } = useWindow.getState();
  (mode === "min" ? enterFull : enterMin)();
}

const BUTTONS = [
  { kind: "is-min", label: STRINGS.window.minimize, glyph: "\u2212", press: minimizeWindow },
  { kind: "is-max", label: STRINGS.window.maximize, glyph: "\u25A1", press: toggleSize },
  { kind: "is-close", label: STRINGS.window.close, glyph: "\u00D7", press: closeWindow },
];

export default function WindowButtons() {
  return (
    <span className="win" data-tauri-drag-region>
      {BUTTONS.map(({ kind, label, glyph, press }) => (
        <button key={kind} className={`win-btn ${kind}`} type="button" title={label} aria-label={label}
          onClick={() => void press()}>
          <i className="win-glyph">{glyph}</i>
        </button>
      ))}
    </span>
  );
}
