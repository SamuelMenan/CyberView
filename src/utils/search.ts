/* Filtrar la biblioteca por texto.
 *
 * `SPEC.md` §22: un campo de búsqueda simple, y **nada de búsqueda
 * semántica ni de IA**. Esto busca en lo que el usuario ve escrito: el
 * nombre del archivo y su carpeta.
 */

import type { MediaItem } from "../types/media";

/**
 * Los elementos que casan con la consulta.
 *
 * Sin consulta devuelve la misma lista, no una copia: una copia nueva en
 * cada pulsación invalidaría la memoización de la cuadrícula y la
 * repintaría entera mientras se teclea.
 */
export function searchItems(items: MediaItem[], query: string): MediaItem[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return items;

  return items.filter(
    (item) =>
      item.fileName.toLowerCase().includes(needle) ||
      item.path.toLowerCase().includes(needle),
  );
}
