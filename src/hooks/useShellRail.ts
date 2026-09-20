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

export type RailId = "all" | "image" | "video" | "import";

const TABS: RailTab<RailId>[] = [
  { id: "all", label: STRINGS.rail.all },
  { id: "image", label: STRINGS.rail.photos },
  { id: "video", label: STRINGS.rail.videos },
  { id: "import", label: STRINGS.rail.import },
];

export function useShellRail(): {
  tabs: RailTab<RailId>[];
  active: RailId;
  select: (id: RailId) => void;
} {
  const view = useUi((s) => s.view);
  const filter = useUi((s) => s.filter);
  const setView = useUi((s) => s.setView);
  const setFilter = useUi((s) => s.setFilter);

  const select = useCallback(
    (id: RailId) => (id === "import" ? setView("import") : setFilter(id)),
    [setFilter, setView],
  );

  return useMemo(
    () => ({ tabs: TABS, active: view === "import" ? "import" : filter, select }),
    [filter, select, view],
  );
}
