/* Qué pestaña del riel está activa y qué hace cada una.
 *
 * Fuera de `App.tsx` por la regla de las 80 líneas de CLAUDE.md. Es la
 * segunda vez que esa regla obliga a sacar algo, y las dos veces tenía
 * razón: App había vuelto a empezar a saber de filtros y de vistas.
 */

import { useCallback, useMemo } from "react";

import type { RailTab } from "../components/LibraryRail";
import { useUi } from "../store/ui";
import { STRINGS } from "../strings";

export type RailId = "all" | "image" | "video" | "import" | "settings";

/* El riel está SIEMPRE, con las cinco. No se monta al escanear.
 *
 * Antes aparecía con los datos, y con él la barra de herramientas y el
 * panel derecho: la aplicación se montaba a trozos delante del usuario,
 * y elegir una carpeta no cambiaba lo que se enseña sino la forma del
 * aparato. Un aparato no cambia de forma; lo que cambia es lo que marcan
 * sus indicadores.
 *
 * Lo que sí depende de los datos es qué pestaña puede hacer algo, y eso
 * se dice apagándola, no quitándola. */
function tabsFor(hasMedia: boolean): RailTab<RailId>[] {
  return [
    { id: "all", label: STRINGS.rail.all },
    { id: "image", label: STRINGS.rail.photos },
    { id: "video", label: STRINGS.rail.videos },
    /* La única que de verdad no puede hacer nada sin archivos: importar
     * cero archivos no es una pantalla, es un error. Las tres de arriba
     * sí llevan a algún sitio — a la biblioteca vacía, que explica qué
     * falta. */
    { id: "import", label: STRINGS.rail.import, disabled: !hasMedia },
    { id: "settings", label: STRINGS.rail.settings },
  ];
}

export function useShellRail(hasMedia: boolean): {
  tabs: RailTab<RailId>[];
  active: RailId | null;
  select: (id: RailId) => void;
} {
  const view = useUi((s) => s.view);
  const filter = useUi((s) => s.filter);
  const setView = useUi((s) => s.setView);
  const setFilter = useUi((s) => s.setFilter);

  /* Dos de las cinco son vistas y tres son filtros. Se distingue por
   * lista y no por un `if` encadenado: con la quinta pestaña el
   * encadenado ya pedía leerse dos veces para saber qué caía en el else. */
  const select = useCallback(
    (id: RailId) => {
      if (id === "import" || id === "settings") {
        setView(id);
        return;
      }
      setFilter(id);
    },
    [setFilter, setView],
  );

  return useMemo(
    () => ({
      tabs: tabsFor(hasMedia),
      /* Ninguna activa en la pantalla de origen: no es una pestaña, es lo
       * que hay antes de elegir. Marcar ALL MEDIA ahí diría que estás
       * viendo todo cuando no estás viendo nada. */
      active:
        view === "home"
          ? null
          : view === "import" || view === "settings"
            ? view
            : filter,
      select,
    }),
    [filter, hasMedia, select, view],
  );
}
