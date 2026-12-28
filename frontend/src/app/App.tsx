import { lazy, Suspense, useEffect } from "react";
import AppShell from "./AppShell";
import { appMounted } from "./startup";
import AboutView from "../features/about/AboutView";
import CacheView from "../features/cache/CacheView";
import DiagnosticsView from "../features/diagnostics/DiagnosticsView";
import HomeView from "../features/source/HomeView";
import ImportView from "../features/import/ImportView";
import LibraryView from "../features/gallery/LibraryView";
import SettingsView from "../features/settings/SettingsView";
import ViewerView from "../features/viewer/ViewerView";
import WelcomeView from "../features/welcome/WelcomeView";
import { useUi } from "../store/ui";

/* Las que se abren de vez en cuando no se cargan al arrancar. */
const CompareView = lazy(() => import("../features/compare/CompareView"));
const ShortcutsView = lazy(() => import("../features/shortcuts/ShortcutsView"));
const SummaryView = lazy(() => import("../features/summary/SummaryView"));

/* Qué se enseña dentro del aparato. Nada más.
 *
 * AGENTS.md lo fija por debajo de 80 líneas, y la regla ha obligado ya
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
  welcome: WelcomeView,
  home: HomeView,
  library: LibraryView,
  import: ImportView,
  settings: SettingsView,
  viewer: ViewerView,
  cache: CacheView,
  diagnostics: DiagnosticsView,
  about: AboutView,
  compare: CompareView,
  summary: SummaryView,
  shortcuts: ShortcutsView,
} as const;

export default function App() {
  const view = useUi((s) => s.view);
  const View = VIEWS[view];
  useEffect(appMounted, []);

  return (
    <AppShell>
      <Suspense>
        <View />
      </Suspense>
    </AppShell>
  );
}
