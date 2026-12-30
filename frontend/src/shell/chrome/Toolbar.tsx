import type { CSSProperties } from "react";

import "./Toolbar.css";

import { THUMB_STEPS, type ThumbStep } from "../../services/thumbs";
import { useSettings } from "../../store/settings";
import { STRINGS } from "../../strings";

/* El tamaño de las miniaturas, en la fila del orbe. El buscador tiene su
 * propio hueco: `SearchBox.tsx`. */

/* Los pasos salen de `services/thumbs.ts`, que es quien los convierte en
 * píxeles. Aquí solo se les pone rótulo: una segunda lista de tamaños se
 * desincronizaría con la primera el día que alguien añada un cuarto. */
const LABELS: Record<ThumbStep, string> = {
  128: STRINGS.toolbar.small,
  192: STRINGS.toolbar.medium,
  256: STRINGS.toolbar.large,
};

export default function Toolbar() {
  const step = useSettings((s) => s.thumbStep);
  const setStep = useSettings((s) => s.setThumbStep);

  return (
    <div className="toolbar">
      <div className="seg cv-glass" role="group" aria-label={STRINGS.toolbar.size}>
        {THUMB_STEPS.map((value) => (
          <button
            key={value}
            type="button"
            className={value === step ? "seg-btn is-on" : "seg-btn"}
            aria-pressed={value === step}
            onClick={() => setStep(value)}
          >
            {LABELS[value]}
          </button>
        ))}
        <span className="seg-mark" aria-hidden="true" style={{ "--seg-at": THUMB_STEPS.indexOf(step) } as CSSProperties} />
      </div>

    </div>
  );
}
