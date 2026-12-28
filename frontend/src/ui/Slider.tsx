/* La barra segmentada: solo una lectura, o un mando si se puede mover.
 * Sin `onChange` no se enfoca — un control que no controla nada en el
 * camino del tabulador es un callejón sin salida. */

import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import { fractionAt } from "../utils/track";

export default function Slider({ value, shown = value, label, step = 0.02, vertical = false, className = "", onHover, onChange }: {
  /** 0–1. */
  value: number;
  /** Lo que se pinta, si no es el valor: callado es la barra a cero. */
  shown?: number;
  label: string;
  /** Cuánto mueve cada flecha. */
  step?: number;
  /** Si arriba y abajo también valen. */
  vertical?: boolean;
  className?: string;
  /** Por dónde pasa el ratón, 0–1; `null` al salir. */
  onHover?: (value: number | null) => void;
  onChange?: (value: number) => void;
}) {
  const percentOf = (of: number) => Math.round(Math.min(1, Math.max(0, of)) * 100);
  const control = onChange && {
    role: "slider",
    tabIndex: 0,
    "aria-label": label,
    "aria-valuemin": 0,
    "aria-valuemax": 100,
    "aria-valuenow": percentOf(value),
    onClick: (event: MouseEvent<HTMLElement>) => {
      const at = fractionAt(event);
      if (at !== null) onChange(at);
    },
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const at = fractionAt(event);
      if (at === null) return;
      onHover?.(at);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) onChange(at);
    },
    onPointerLeave: () => onHover?.(null),
    onKeyDown: (event: KeyboardEvent) => {
      const up = event.key === "ArrowRight" || (vertical && event.key === "ArrowUp");
      const down = event.key === "ArrowLeft" || (vertical && event.key === "ArrowDown");
      if (!up && !down) return;
      event.preventDefault();
      onChange(value + (up ? step : -step));
    },
  };
  return (
    <div className={`cv-progress cv-in ${className}`.trim()} {...control}>
      <div className="cv-progress-fill" style={{ width: `${percentOf(shown)}%` }} />
    </div>
  );
}
