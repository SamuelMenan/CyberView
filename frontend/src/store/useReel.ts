/* El carrete: la lista que la pantalla está enseñando, y cómo se pasa de
 * un archivo al siguiente.
 *
 * # Por qué es un hook y no una función suelta
 *
 * Porque el carrete no es la biblioteca. `useLibrary.items` es todo lo
 * que se escaneó; lo que se ve es eso **después del filtro del riel y de
 * la búsqueda**, y pasar de archivo tiene que recorrer lo que se ve. Con
 * VIDEOS activo, una flecha que saca una foto ha cambiado de lista sin
 * avisar; con una búsqueda puesta, saca un archivo que la pantalla no
 * enseña.
 *
 * # Por qué lo comparten tres sitios
 *
 * Porque ya había dos recorridos distintos y se estaban separando: la
 * cuadrícula filtraba por riel **y** por búsqueda, y el visor solo por
 * riel. Ahora que la barra del pie también pasa de archivo serían tres, y
 * tres formas de contestar «cuál es el siguiente» es un fallo esperando a
 * que alguien busque algo antes de pulsar la flecha.
 *
 * Es el mismo criterio que `utils/track.ts`: cuando la segunda copia
 * aparece, la pieza sube a un sitio común.
 */

import { useCallback, useMemo } from "react";

import { useLibrary } from "./library";
import { useSelection } from "./selection";
import { useSettings } from "./settings";
import { useUi, type MediaFilter } from "./ui";
import { searchItems } from "../utils/search";
import { parseStamp, sortItems, type SortKey } from "../utils/sort";
import type { MediaItem } from "../types/media";
import type { ItemDetails } from "../types/metadata";

export interface Reel {
  /** Lo que la pantalla enseña, en su orden. */
  items: MediaItem[];
  /** Dónde está lo seleccionado, o `-1` si no está en el carrete. */
  index: number;
  current: MediaItem | undefined;
  /** Mueve la selección tantos puestos. Da la vuelta por los extremos. */
  step: (delta: number) => void;
  /** Con un solo archivo no hay a dónde ir, y los botones se apagan. */
  canStep: boolean;
}

interface Inputs {
  all: MediaItem[];
  details: ReadonlyMap<string, ItemDetails> | null;
  cameraModel: string | null;
  filter: MediaFilter;
  query: string;
  minRating: number;
  onlyNew: boolean;
  /** El que se está mirando no desaparece por quitarle una estrella. */
  keep: string | null;
  by: SortKey;
  reversed: boolean;
}

/** Cuándo se hizo: lo que dice el archivo por dentro y, si no, su fecha. */
export const capturedAt = (item: MediaItem, details: ReadonlyMap<string, ItemDetails> | null): number | null =>
  parseStamp(details?.get(item.id)?.takenAt) ?? item.modified;

/* La lista la piden a la vez la cuadrícula, la barra de herramientas y la del
 * pie. Es la misma, así que se calcula una vez. */
let last: { inputs: Inputs; items: MediaItem[]; places: Map<string, number> } | null = null;

function reelOf(inputs: Inputs) {
  const before = last?.inputs;
  if (last && before && (Object.keys(inputs) as (keyof Inputs)[]).every((name) => inputs[name] === before[name])) return last;

  const { all, details, cameraModel, filter, query, minRating, onlyNew, keep, by, reversed } = inputs;
  /* El filtro primero y la búsqueda después, no al revés: teclear con
   * VIDEOS activo busca entre los vídeos, que es lo que dice la pantalla. */
  const kept = filter === "all" && minRating === 0 && !onlyNew ? all : all.filter((item) =>
    (filter === "all" || item.kind === filter)
    && (item.id === keep || (item.rating >= minRating && !(onlyNew && item.imported))));
  const items = sortItems(searchItems(kept, query, cameraModel, details), by, reversed,
    details === null ? undefined : (item) => capturedAt(item, details));
  last = { inputs, items, places: new Map(items.map((item, index) => [item.id, index])) };
  return last;
}

export function useReel(): Reel {
  const all = useLibrary((s) => s.items);
  /* Hasta que están todas las fechas no se ordena por ellas. */
  const details = useLibrary((s) => (s.detailed ? s.details : null));
  const cameraModel = useLibrary((s) => s.cameraModel);
  const filter = useUi((s) => s.filter);
  const query = useUi((s) => s.search);
  const minRating = useUi((s) => s.minRating);
  const onlyNew = useUi((s) => s.onlyNew);
  const by = useSettings((s) => s.sortBy);
  const reversed = useSettings((s) => s.sortReversed);
  const selectedId = useSelection((s) => s.selectedId);
  const select = useSelection((s) => s.select);
  const watching = useUi((s) => s.view === "viewer");
  const keep = watching && (minRating > 0 || onlyNew) ? selectedId : null;

  const { items, places } = reelOf({ all, details, cameraModel, filter, query, minRating, onlyNew, keep, by, reversed });
  const index = (selectedId === null ? undefined : places.get(selectedId)) ?? -1;

  const step = useCallback(
    (delta: number) => {
      if (items.length === 0 || index === -1) return;
      /* Da la vuelta. En un carrete de cámara la última lleva a la
       * primera; parar en seco al final parece que se ha roto. */
      const next = (index + delta + items.length) % items.length;
      select(items[next].id);
    },
    [index, items, select],
  );

  return useMemo(() => ({
    items,
    index,
    current: index === -1 ? undefined : items[index],
    step,
    /* Hace falta algo seleccionado Y algo a lo que ir: sin selección, un
     * "siguiente" no tiene desde dónde contar. */
    canStep: index !== -1 && items.length > 1,
  }), [items, index, step]);
}
