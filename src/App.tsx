import "./App.css";

import Shell from "./components/Shell";
import CacheView from "./views/CacheView";
import DiagnosticsView from "./views/DiagnosticsView";
import HomeView from "./views/HomeView";
import ImportView from "./views/ImportView";
import LibraryView from "./views/LibraryView";
import SettingsView from "./views/SettingsView";
import ViewerView from "./views/ViewerView";
import { useUi } from "./store/ui";

/* Qué se enseña dentro del aparato. Nada más.
 *
 * CLAUDE.md lo fija por debajo de 80 líneas, y la regla ha obligado ya
 * cuatro veces a sacar algo de aquí: el menú, el riel, el pie y, la
 * última, la composición entera del chasis. Las cuatro tenían razón —
 * componer el aparato no es elegir vista, y mezclarlo convierte este
 * archivo en el sitio donde acaba todo lo que no tiene casa.
 *
 * La vista sale de `store/ui.ts`, no de un router. */

/* Cuatro vistas ya no caben en un ternario encadenado sin que haya que
 * leerlo dos veces para saber qué cae en el último `else`. Una tabla dice
 * lo mismo y se amplía sin tocar la expresión. */
const VIEWS = {
  home: HomeView,
  library: LibraryView,
  import: ImportView,
  settings: SettingsView,
  viewer: ViewerView,
  cache: CacheView,
  diagnostics: DiagnosticsView,
} as const;

export default function App() {
  const view = useUi((s) => s.view);
  const View = VIEWS[view];

  return (
    <Shell>
      <View />
    </Shell>
  );
}
