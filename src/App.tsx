import "./App.css";

import LibraryRail from "./components/LibraryRail";
import ShellChrome from "./components/ShellChrome";
import InfoPanel from "./components/InfoPanel";
import ShellBody from "./components/ShellBody";
import ShellFrame from "./components/ShellFrame";
import StatusStrip from "./components/StatusStrip";
import TransportBar from "./components/TransportBar";
import OrbMenu from "./components/OrbMenu";
import HomeView from "./views/HomeView";
import ImportView from "./views/ImportView";
import LibraryView from "./views/LibraryView";
import { useShellMenu } from "./hooks/useShellMenu";
import { useShellFoot } from "./hooks/useShellFoot";
import { useShellRail } from "./hooks/useShellRail";
import { useWindowMode } from "./hooks/useWindowMode";
import { useLibrary } from "./store/library";
import { useUi } from "./store/ui";

/* La carcasa y la elección de vista. Nada más.
 *
 * CLAUDE.md lo fija por debajo de 80 líneas y la regla tiene dientes: ya
 * ha obligado tres veces a sacar algo (menú, riel, pie), y las tres veces
 * era App empezando a saber de cosas que no le tocan. La vista sale de
 * `store/ui.ts`, no de un router. */

export default function App() {
  const view = useUi((s) => s.view);
  const hasMedia = useLibrary((s) => s.items.length > 0);
  const { tabs, active, select } = useShellRail();
  const menu = useShellMenu();
  const mode = useWindowMode();
  const foot = useShellFoot();

  /* Sin nada escaneado el riel no lleva a ninguna parte, así que no se
   * enseña: una fila de pestañas muertas es peor que ninguna. */
  const rail = hasMedia ? (
    <LibraryRail tabs={tabs} active={active} onSelect={select} inlineIcons={mode === "full"} />
  ) : undefined;

  return (
    <ShellFrame className="app-shell" shaped={mode === "min"}>
      {/* Se arrastra desde TODO el chasis, por debajo de los controles:
          una tira fina la recorta la silueta. Ver `app-drag` en App.css. */}
      <div className="app-drag" data-tauri-drag-region />

      <ShellChrome menu={menu} hasMedia={hasMedia} mode={mode} />

      {/* A tamaño mínimo el orbe es el ÚNICO acceso al menú, así que
          despliega; a tamaño completo la barra ya está y vuelve a ser
          solo la identidad de la esquina, de ahí el `span` inerte. */}
      {mode === "min" ? (
        <OrbMenu actions={menu} hasMedia={hasMedia} />
      ) : (
        <span className="app-orb" aria-hidden="true" />
      )}

      <ShellBody
        withBands={mode === "full"}
        rail={rail}
        stage={
          view === "import" ? <ImportView /> : view === "library" ? <LibraryView /> : <HomeView />
        }
        side={hasMedia ? <InfoPanel /> : undefined}
        status={
          <StatusStrip
            status={foot.status}
            counts={foot.counts}
            totalLabel={foot.totalLabel}
            totalValue={foot.totalValue}
            lit={foot.running}
          />
        }
        transport={<TransportBar progress={foot.progress} readout={foot.readout} />}
      />
    </ShellFrame>
  );
}
