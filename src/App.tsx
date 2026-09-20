import "./App.css";

import LibraryRail from "./components/LibraryRail";
import ShellChrome from "./components/ShellChrome";
import ShellFrame from "./components/ShellFrame";
import OrbMenu from "./components/OrbMenu";
import HomeView from "./views/HomeView";
import ImportView from "./views/ImportView";
import LibraryView from "./views/LibraryView";
import { useShellMenu } from "./hooks/useShellMenu";
import { useShellRail } from "./hooks/useShellRail";
import { useWindowMode } from "./hooks/useWindowMode";
import { useLibrary } from "./store/library";
import { useUi } from "./store/ui";

/* La carcasa y la elección de vista. Nada más.
 *
 * CLAUDE.md fija este archivo por debajo de 80 líneas, y la regla tiene
 * dientes: en cuanto App empieza a saber de escaneos, de selección o de
 * importación, se convierte en el sitio donde acaba todo lo que no tiene
 * casa. La vista sale de `store/ui.ts`, no de un router.
 */

export default function App() {
  const view = useUi((s) => s.view);
  const hasMedia = useLibrary((s) => s.items.length > 0);
  const { tabs, active, select } = useShellRail();
  const menu = useShellMenu();
  const mode = useWindowMode();

  return (
    <ShellFrame className="app-shell" shaped={mode === "min"}>
      {/* Se arrastra desde TODO el chasis, no desde una tira.
          
          La franja de título vive en y=0, pero el canto superior baja en
          platillo justo ahí, así que parte de ella queda fuera de la
          región de la ventana — y fuera de la región no hay ventana, de
          modo que el clic no llega a nadie. Una capa a pantalla completa
          por DEBAJO de todo lo interactivo no depende de la geometría: lo
          arrastrable es lo que no tape ningún control, que además es
          justo como se comportan las skins de WMP. */}
      <div className="app-drag" data-tauri-drag-region />

      <ShellChrome menu={menu} hasMedia={hasMedia} mode={mode} />

      {/* El orbe. A tamaño mínimo es el ÚNICO punto de entrada al menú,
          así que despliega; a tamaño completo la barra ya está y el orbe
          es solo la identidad de la esquina, de ahí que sea un `span`
          inerte y no un botón que no hace nada. */}
      {mode === "min" ? (
        <OrbMenu actions={menu} hasMedia={hasMedia} />
      ) : (
        <span className="app-orb" aria-hidden="true" />
      )}

      {/* Sin nada escaneado el riel no lleva a ninguna parte, así que no
          se enseña: una fila de pestañas muertas es peor que ninguna. */}
      {hasMedia && <LibraryRail tabs={tabs} active={active} onSelect={select} />}

      <div
        className={[
          "app-stage",
          hasMedia ? "has-rail" : "",
          mode === "full" ? "has-bands" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {view === "import" ? (
          <ImportView />
        ) : view === "library" ? (
          <LibraryView />
        ) : (
          <HomeView />
        )}
      </div>
    </ShellFrame>
  );
}
