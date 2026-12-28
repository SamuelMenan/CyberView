import type { CSSProperties } from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";

import "./Toolbar.css";
import "../../ui/Menu.css";

import type { RailTab } from "../../types/rail";
import { THUMB_STEPS, type ThumbStep } from "../../services/thumbs";
import { useSettings } from "../../store/settings";
import { useReel } from "../../store/useReel";
import { useUi } from "../../store/ui";
import { STRINGS } from "../../strings";

/* ═══════════════════════════════════════════════════════════════════════
 * Toolbar — tamaño de miniatura y búsqueda, en la banda del orbe.
 *
 * **No es una tira propia.** Ninguna de las dos referencias tiene una
 * barra de herramientas: son capturas de un estado concreto. Lo que sí
 * piden es un campo de búsqueda (`SPEC.md` §22) y tres pasos de tamaño
 * de miniatura (`PLAN.md` §5), y WMP9 pone sus controles exactamente
 * aquí — en la banda del orbe, que hasta ahora estaba casi vacía.
 *
 * Añadir una tira que la referencia no tiene habría sido alejarse de ella
 * para cumplir el SPEC; ponerlo aquí cumple los dos.
 *
 * A la derecha va el desplegable de vista, que es el `Now Playing ▾` de
 * WMP9. No es adorno ni relleno: en la referencia esa banda tiene el orbe
 * a un extremo y el desplegable al otro, y ese equilibrio es la mitad de
 * lo que la hace reconocible. Sin él, la banda del orbe eran seiscientos
 * píxeles de azul vacío y el modo completo se veía sin terminar. Va sobre
 * el panel derecho, del que copia el ancho, igual que en la referencia.
 *
 * Duplica lo que hace el riel, y eso está bien: el riel puede no estar
 * —no hay riel sin nada escaneado— y en la referencia conviven los dos.
 * ═══════════════════════════════════════════════════════════════════════ */

/* Los pasos salen de `services/thumbs.ts`, que es quien los convierte en
 * píxeles. Aquí solo se les pone rótulo: una segunda lista de tamaños se
 * desincronizaría con la primera el día que alguien añada un cuarto. */
const LABELS: Record<ThumbStep, string> = {
  128: STRINGS.toolbar.small,
  192: STRINGS.toolbar.medium,
  256: STRINGS.toolbar.large,
};

export default function Toolbar<T extends string>({
  tabs,
  active,
  onSelect,
  hasMedia,
}: {
  tabs: RailTab<T>[];
  active: T | null;
  onSelect: (id: T) => void;
  /** Sin archivos no hay nada que buscar; el tamaño sí se elige igual. */
  hasMedia: boolean;
}) {
  const step = useSettings((s) => s.thumbStep);
  const setStep = useSettings((s) => s.setThumbStep);
  const search = useUi((s) => s.search);
  const setSearch = useUi((s) => s.setSearch);

  const found = useReel().items.length;
  const nothing = hasMedia && found === 0 && search.trim() !== "";

  /* Sin pestaña activa —la pantalla de origen— el desplegable no miente
   * diciendo ALL MEDIA: enseña el rótulo de "sin fuente". */
  const activeLabel = tabs.find((tab) => tab.id === active)?.label ?? STRINGS.foot.idle;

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
        <span className="seg-mark" aria-hidden="true" style={{ "--seg-at": THUMB_STEPS.indexOf(step) } as CSSProperties} />
      </div>

      <span className="tb-sep" aria-hidden="true" />

      {/* Apagado y no escondido: el hueco sigue diciendo que aquí se
          busca. El segmentado de al lado NO se apaga — el tamaño de
          miniatura es una preferencia y se puede elegir antes de tener
          nada, igual que el tema. */}
      <input
        type="search"
        className="cv-field cv-in toolbar-search"
        data-nothing={nothing || undefined}
        placeholder={STRINGS.toolbar.search}
        aria-label={STRINGS.toolbar.search}
        value={search}
        disabled={!hasMedia}
        onChange={(event) => setSearch(event.target.value)}
      />

      {/* El desplegable sale de `react-dropdown-menu`, el mismo que el
          orbe: Radix pone el teclado —flechas, Escape, foco de vuelta— y
          ni un píxel. El aspecto de la lista es el de `ui/Menu.css`,
          compartido, para que una entrada se vea igual se abra desde
          donde se abra. */}
      <Dropdown.Root>
        <Dropdown.Trigger asChild>
          <button
            type="button"
            className="view-select cv-out"
            title={STRINGS.toolbar.view}
            aria-label={STRINGS.toolbar.view}
          >
            <span className="view-label">{activeLabel}</span>
            {/* Dibujado con bordes y no escrito: el glifo ▾ sale de una
                fuente distinta en cada equipo. Mismo criterio que el
                triángulo del pomo de transporte. */}
            <span className="view-caret" aria-hidden="true" />
          </button>
        </Dropdown.Trigger>

        <Dropdown.Portal>
          <Dropdown.Content className="menu-pop" align="end" sideOffset={4}>
            {tabs.map((tab) => (
              <Dropdown.Item
                key={tab.id}
                className={tab.id === active ? "menu-item is-on" : "menu-item"}
                disabled={tab.disabled}
                onSelect={() => onSelect(tab.id)}
              >
                {tab.label}
              </Dropdown.Item>
            ))}
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
    </div>
  );
}
