import { useRef, type ReactNode } from "react";

import "./Stage.css";
import type { View } from "../../store/ui";
import Osd from "./Osd";
import { useScene } from "./useScene";

/** El campo negro del centro: cabecera arriba, y la vista en el resto. */
export default function Stage({ view, header, dropping, marks, children }: {
  view: View;
  header?: ReactNode;
  /** Hay algo colgando sobre la ventana, esperando a soltarse. */
  dropping: boolean;
  /** Los corchetes de encuadre: solo donde no pisan texto ni botones. */
  marks: boolean;
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  useScene(content, view);
  return (
    <div className={`stage cv-in${dropping ? " is-drop" : ""}${marks ? " has-marks" : ""}`}>
      {header}
      <div className="stage-content cv-edges" ref={content}>{children}</div>
      <Osd />
    </div>
  );
}
