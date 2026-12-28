import type { ReactNode } from "react";

import "./Stage.css";

/** El campo negro del centro: cabecera arriba, y la vista en el resto. */
export default function Stage({ header, dropping, marks, children }: {
  header?: ReactNode;
  /** Hay algo colgando sobre la ventana, esperando a soltarse. */
  dropping: boolean;
  /** Los corchetes de encuadre: solo donde no pisan texto ni botones. */
  marks: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`stage cv-in${dropping ? " is-drop" : ""}${marks ? " has-marks" : ""}`}>
      {header}
      <div className="stage-content">{children}</div>
    </div>
  );
}
