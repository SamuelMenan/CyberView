/* El orden de la biblioteca.
 *
 * `PLAN.md` §1, principio 2: "el árbol DCIM es un detalle de la cámara, no
 * del usuario. El escáner lo aplana y lo descarta. La biblioteca es plana,
 * **ordenada por fecha de captura**."
 *
 * Aplanarlo ya se hacía. Ordenarlo no: `store/library.ts` llevaba un
 * comentario diciendo que los lotes se concatenan sin ordenar porque "se
 * ordena una vez al final", y ese final no existía en ninguna parte. La
 * cuadrícula salía en el orden en que `walkdir` pisó las carpetas.
 *
 * # Qué fecha, exactamente
 *
 * Al acabar el escaneo solo se sabe el `mtime`, y con él se ordena: en una
 * tarjeta es la hora del disparo, porque nadie toca el archivo después. La
 * de captura de verdad está dentro de cada archivo y se lee luego, con
 * calma; cuando están todas, `sortItems` ordena por ella.
 */

import type { MediaItem } from "../types/media";

/**
 * Los mismos elementos, del más reciente al más antiguo.
 *
 * # Por qué descendente
 *
 * Porque la sesión que describe `PLAN.md` §1 empieza justo después de
 * sacar la tarjeta de la cámara. Lo que el usuario viene a ver son las
 * fotos que acaba de hacer, y con orden ascendente estarían al final de
 * 4.000 miniaturas.
 *
 * # Por qué el nombre desempata
 *
 * Una ráfaga escribe varios archivos dentro del mismo segundo, y muchos
 * sistemas de archivos —FAT32, el de casi toda tarjeta— guardan la hora
 * con 2 segundos de resolución. Sin desempate, el orden de una ráfaga
 * sería el que quisiera el motor de `sort` ese día, y volver a escanear la
 * misma carpeta podría dar otro. Un orden que cambia solo parece un fallo
 * aunque no lo sea.
 *
 * El nombre asciende aunque la fecha descienda, y es a propósito:
 * `DSC00001` antes que `DSC00002` es el orden en que se dispararon.
 */
export function byCaptureDate(items: MediaItem[]): MediaItem[] {
  return [...items].sort(compare);
}

function compare(a: MediaItem, b: MediaItem): number {
  return compareDates(a.modified, b.modified) || a.fileName.localeCompare(b.fileName);
}

/* Sin fecha, al final. No es «el más antiguo»: es que no se sabe. */
function compareDates(a: number | null, b: number | null): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return b - a;
}

export const SORT_KEYS = ["date", "name", "size", "type", "rating"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

/* Uno para todos: `DSC2` antes que `DSC10`. */
const names = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const extension = ({ fileName }: MediaItem) => fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase();

/** Lo que se espera ver primero: lo último, lo mayor, lo mejor. */
const COMPARE: Record<Exclude<SortKey, "date">, (a: MediaItem, b: MediaItem) => number> = {
  name: (a, b) => names.compare(a.fileName, b.fileName),
  size: (a, b) => b.size - a.size,
  type: (a, b) => names.compare(extension(a), extension(b)),
  rating: (a, b) => b.rating - a.rating,
};

/**
 * `items` llega ya por fecha de archivo, y eso desempata lo demás.
 * `dateOf` da la de captura, o falta si aún no se saben todas.
 */
export function sortItems(items: MediaItem[], by: SortKey, reversed: boolean, dateOf?: (item: MediaItem) => number | null): MediaItem[] {
  let sorted = items;
  if (by !== "date") sorted = [...items].sort(COMPARE[by]);
  else if (dateOf) {
    const dates = new Map(items.map((item) => [item, dateOf(item)]));
    sorted = [...items].sort((a, b) => compareDates(dates.get(a) ?? null, dates.get(b) ?? null) || a.fileName.localeCompare(b.fileName));
  }
  return reversed ? [...sorted].reverse() : sorted;
}

/** `2012-09-14T18:03:00` es la hora que marcaba la cámara, no UTC. */
export function parseStamp(stamp: string | null | undefined): number | null {
  const parts = stamp?.match(/\d+/g)?.map(Number);
  if (!parts || parts.length < 6) return null;
  const [year, month, day, hour, minute, second] = parts;
  return new Date(year, month - 1, day, hour, minute, second).getTime();
}
