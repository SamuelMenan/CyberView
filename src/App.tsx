import { useCallback } from "react";

import "./App.css";

import LibraryRail, { type RailTab } from "./components/LibraryRail";
import ShellChrome from "./components/ShellChrome";
import ShellFrame from "./components/ShellFrame";
import HomeView from "./views/HomeView";
import ImportView from "./views/ImportView";
import LibraryView from "./views/LibraryView";
import { useShellMenu } from "./hooks/useShellMenu";
import { useLibrary } from "./store/library";
import { useUi } from "./store/ui";
import { STRINGS } from "./strings";

/* La carcasa y la elección de vista. Nada más.
 *
 * CLAUDE.md fija este archivo por debajo de 80 líneas, y la regla tiene
 * dientes: en cuanto App empieza a saber de escaneos, de selección o de
 * importación, se convierte en el sitio donde acaba todo lo que no tiene
 * casa. La vista sale de `store/ui.ts`, no de un router.
 */

type RailId = "all" | "image" | "video" | "import";

const TABS: RailTab<RailId>[] = [
  { id: "all", label: STRINGS.rail.all },
  { id: "image", label: STRINGS.rail.photos },
  { id: "video", label: STRINGS.rail.videos },
  { id: "import", label: STRINGS.rail.import },
];

export default function App() {
  const view = useUi((s) => s.view);
  const filter = useUi((s) => s.filter);
  const setView = useUi((s) => s.setView);
  const setFilter = useUi((s) => s.setFilter);
  const hasMedia = useLibrary((s) => s.items.length > 0);

  const active: RailId = view === "import" ? "import" : filter;

  const select = useCallback(
    (id: RailId) => (id === "import" ? setView("import") : setFilter(id)),
    [setFilter, setView],
  );

  const menu = useShellMenu();

  return (
    <ShellFrame className="app-shell">
      {/* Se arrastra desde TODO el chasis, no desde una tira.
          
          La franja de título vive en y=0, pero el canto superior baja en
          platillo justo ahí, así que parte de ella queda fuera de la
          región de la ventana — y fuera de la región no hay ventana, de
          modo que el clic no llega a nadie. Una capa a pantalla completa
          por DEBAJO de todo lo interactivo no depende de la geometría: lo
          arrastrable es lo que no tape ningún control, que además es
          justo como se comportan las skins de WMP. */}
      <div className="app-drag" data-tauri-drag-region />

      <ShellChrome menu={menu} hasMedia={hasMedia} />

      {/* Banda 3. El orbe es la identidad de la esquina en WMP8 y en
          WMP9. Todavía no despliega nada —de eso se encarga la barra— así
          que es un `span`: algo que parece pulsable y no hace nada es
          peor que algo que no lo parece. */}
      <span className="app-orb" aria-hidden="true" />

      {/* Sin nada escaneado el riel no lleva a ninguna parte, así que no
          se enseña: una fila de pestañas muertas es peor que ninguna. */}
      {hasMedia && <LibraryRail tabs={TABS} active={active} onSelect={select} />}

      <div className={hasMedia ? "app-stage has-rail" : "app-stage"}>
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
