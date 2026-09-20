import "./App.css";

import ShellFrame from "./components/ShellFrame";
import HomeView from "./views/HomeView";
import ImportView from "./views/ImportView";
import LibraryView from "./views/LibraryView";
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

  return (
    <ShellFrame className="app-shell">
      {/* La ventana no tiene barra de título (`decorations: false`), así
          que sin una zona de arrastre no se puede mover. Es provisional:
          cuando exista la banda superior con el orbe y los botones de
          ventana, el arrastre vive ahí, como en la referencia. */}
      <div className="app-drag" data-tauri-drag-region />

      <div className="app-stage">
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
