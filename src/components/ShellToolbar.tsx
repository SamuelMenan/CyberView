import "./ShellToolbar.css";

import { THUMB_STEPS, type ThumbStep } from "../services/thumbs";
import { useUi } from "../store/ui";
import { STRINGS } from "../strings";

/* ═══════════════════════════════════════════════════════════════════════
 * ShellToolbar — tamaño de miniatura y búsqueda, en la banda del orbe.
 *
 * **No es una tira propia.** Ninguna de las dos referencias tiene una
 * barra de herramientas: son capturas de un estado concreto. Lo que sí
 * piden es un campo de búsqueda (`SPEC.md` §22) y tres pasos de tamaño
 * de miniatura (`PLAN.md` §5), y WMP9 pone sus controles exactamente
 * aquí — en la banda del orbe, que hasta ahora estaba casi vacía.
 *
 * Añadir una tira que la referencia no tiene habría sido alejarse de ella
 * para cumplir el SPEC; ponerlo aquí cumple los dos.
 * ═══════════════════════════════════════════════════════════════════════ */

/* Los pasos salen de `services/thumbs.ts`, que es quien los convierte en
 * píxeles. Aquí solo se les pone rótulo: una segunda lista de tamaños se
 * desincronizaría con la primera el día que alguien añada un cuarto. */
const LABELS: Record<ThumbStep, string> = {
  128: STRINGS.toolbar.small,
  192: STRINGS.toolbar.medium,
  256: STRINGS.toolbar.large,
};

export default function ShellToolbar() {
  const step = useUi((s) => s.thumbStep);
  const setStep = useUi((s) => s.setThumbStep);
  const search = useUi((s) => s.search);
  const setSearch = useUi((s) => s.setSearch);

  return (
    <div className="toolbar">
      {/* Segmentado: los tres pasos comparten canto, con −1px de solape
          para que el bisel entre dos botones sea uno solo y no dos
          pegados. */}
      <div className="seg" role="group" aria-label={STRINGS.toolbar.size}>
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
      </div>

      <span className="tb-sep" aria-hidden="true" />

      <input
        type="search"
        className="cv-field cv-in toolbar-search"
        placeholder={STRINGS.toolbar.search}
        aria-label={STRINGS.toolbar.search}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
    </div>
  );
}
