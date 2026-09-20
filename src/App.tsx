import "./App.css";

import Shell from "./components/Shell";
import HomeView from "./views/HomeView";
import ImportView from "./views/ImportView";
import LibraryView from "./views/LibraryView";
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

export default function App() {
  const view = useUi((s) => s.view);

  return (
    <Shell>
      {view === "import" ? <ImportView /> : view === "library" ? <LibraryView /> : <HomeView />}
    </Shell>
  );
}
