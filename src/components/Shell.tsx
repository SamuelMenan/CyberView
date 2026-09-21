import type { ReactNode } from "react";

import CardInfo from "./CardInfo";
import LibraryRail from "./LibraryRail";
import OrbMenu from "./OrbMenu";
import ShellBody from "./ShellBody";
import ShellChrome from "./ShellChrome";
import ShellFrame from "./ShellFrame";
import ShellToolbar from "./ShellToolbar";
import StageHeader from "./StageHeader";
import StatusStrip from "./StatusStrip";
import TransportBar from "./TransportBar";
import { maximizeWindow } from "../services/window";
import { useShellFoot } from "../hooks/useShellFoot";
import { useShellMenu } from "../hooks/useShellMenu";
import { useShellRail } from "../hooks/useShellRail";
import { useWindowMode } from "../hooks/useWindowMode";
import { useLibrary } from "../store/library";
import { useUi } from "../store/ui";
import { STRINGS } from "../strings";

/* ═══════════════════════════════════════════════════════════════════════
 * Shell — el aparato entero, menos lo que se enseña dentro.
 *
 * Vive aquí y no en `App.tsx` por la regla de las 80 líneas, y esta vez
 * la regla señalaba algo más que longitud: componer el chasis —silueta,
 * bandas, orbe, riel, panel, pie— **no es elegir vista**. Son dos
 * trabajos, y App solo tiene que hacer el segundo.
 *
 * Todo lo que cambia entre modo mínimo y completo se decide aquí, en un
 * sitio, en vez de repartido por la aplicación.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function Shell({ children }: { children: ReactNode }) {
  const hasMedia = useLibrary((s) => s.items.length > 0);
  const root = useLibrary((s) => s.root);
  const view = useUi((s) => s.view);
  const { tabs, active, select } = useShellRail();
  const menu = useShellMenu();
  const mode = useWindowMode();
  const foot = useShellFoot();

  /* Sin datos no se enseñan: una fila de pestañas muertas, o una ruta
   * vacía, son peores que nada. */
  const rail = hasMedia ? (
    <LibraryRail tabs={tabs} active={active} onSelect={select} inlineIcons={mode === "full"} />
  ) : undefined;

  return (
    <ShellFrame className="app-shell" mode={mode}>
      {/* Se arrastra desde TODO el chasis, por debajo de los controles:
          una tira fina la recorta la silueta. Ver `app-drag` en App.css.

          Y a tamaño mínimo, el doble clic lleva a completo. Ya no es el
          único camino —el botón está— pero se queda: es el gesto que
          quien usa Windows trae aprendido, y no cuesta un píxel.

          `maximizeWindow` y no un toggle, y el motivo no es de estilo:
          `data-tauri-drag-region` trae SU PROPIO doble clic que alterna
          maximizado. Hoy no se nota porque el permiso que necesita no
          está concedido, pero el día que alguien lo añada, dos toggles
          seguidos se cancelan y el gesto dejaría de hacer nada — un fallo
          mudo y desconcertante. Una orden con dirección da lo mismo se
          dispare una vez o dos.

          A tamaño completo no: ahí lo hace la franja de título, y que
          además lo hiciera el fondo sorprendería. */}
      <div
        className="app-drag"
        data-tauri-drag-region
        onDoubleClick={mode === "min" ? () => void maximizeWindow() : undefined}
      />

      <ShellChrome menu={menu} hasMedia={hasMedia} mode={mode} />

      {/* A tamaño mínimo el orbe es el único acceso al menú; a tamaño
          completo la barra ya está y vuelve a ser la identidad de la
          esquina, de ahí el `span` inerte. */}
      {mode === "min" ? (
        <OrbMenu actions={menu} hasMedia={hasMedia} />
      ) : (
        <span className="app-orb" aria-hidden="true" />
      )}

      {/* Los controles viven en la banda del orbe, no en una tira
          propia: ninguna referencia tiene barra de herramientas, pero el
          SPEC pide búsqueda y tamaños.

          Solo a tamaño completo. A tamaño mínimo la banda alta lleva el
          orbe y los botones de ventana y NADA MÁS —CLAUDE.md es explícito—
          y además el platillo del canto superior baja justo ahí: lo que se
          pusiera se lo comería la silueta. */}
      {mode === "full" && hasMedia && (
        <ShellToolbar tabs={tabs} active={active} onSelect={select} />
      )}

      <ShellBody
        rail={rail}
        stageHeader={
          /* La ruta encabeza lo que SALE de esa carpeta. Sobre SETTINGS no
             encabeza nada: se leía como si los ajustes fueran de esa
             tarjeta. */
          root !== null && view !== "settings" ? <StageHeader path={root} /> : undefined
        }
        stage={children}
        side={hasMedia ? <CardInfo /> : undefined}
        sideLabel={STRINGS.meta.card}
        status={
          <StatusStrip
            status={foot.status}
            counts={foot.counts}
            totalLabel={foot.totalLabel}
            totalValue={foot.totalValue}
            lit={foot.running}
          />
        }
        transport={
          <TransportBar
            progress={foot.progress}
            readout={foot.readout}
            playing={foot.playing}
            onPlay={foot.onPlay}
            onSeek={foot.onSeek}
            playLabel={foot.playing === true ? STRINGS.foot.pause : STRINGS.foot.play}
            seekLabel={STRINGS.foot.seek}
          />
        }
      />
    </ShellFrame>
  );
}
