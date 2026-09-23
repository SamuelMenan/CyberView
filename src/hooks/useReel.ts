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

import { useLibrary } from "../store/library";
import { useSelection } from "../store/selection";
import { useUi } from "../store/ui";
import { searchItems } from "../utils/search";
import type { MediaItem } from "../types/media";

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

export function useReel(): Reel {
  const all = useLibrary((s) => s.items);
  const cameraModel = useLibrary((s) => s.cameraModel);
  const filter = useUi((s) => s.filter);
  const query = useUi((s) => s.search);
  const selectedId = useSelection((s) => s.selectedId);
  const select = useSelection((s) => s.select);

  /* El filtro primero y la búsqueda después, no al revés: teclear con
   * VIDEOS activo busca entre los vídeos, que es lo que dice la pantalla. */
  const items = useMemo(() => {
    const kind = filter === "all" ? all : all.filter((item) => item.kind === filter);
    return searchItems(kind, query, cameraModel);
  }, [all, cameraModel, filter, query]);

  const index = items.findIndex((item) => item.id === selectedId);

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

  return {
    items,
    index,
    current: index === -1 ? undefined : items[index],
    step,
    /* Hace falta algo seleccionado Y algo a lo que ir: sin selección, un
     * "siguiente" no tiene desde dónde contar. */
    canStep: index !== -1 && items.length > 1,
  };
}
