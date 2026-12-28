/* Filtrar la biblioteca por texto.
 *
 * `SPEC.md` §22: un campo de búsqueda simple sobre **nombre de archivo,
 * fecha y modelo de cámara**, y **nada de búsqueda semántica ni de IA**.
 * Esto busca en lo que el usuario ve escrito, que es literalmente eso:
 * los tres criterios del SPEC son las tres cosas que la pantalla enseña
 * de un archivo.
 */

import type { MediaItem } from "../types/media";
import type { ItemDetails } from "../types/metadata";
import { parseStamp } from "./sort";

/**
 * Los elementos que casan con la consulta.
 *
 * Sin consulta devuelve la misma lista, no una copia: una copia nueva en
 * cada pulsación invalidaría la memoización de la cuadrícula y la
 * repintaría entera mientras se teclea.
 *
 * Con `details` leídos, cada archivo tiene su fecha de captura y su cámara.
 * `cameraModel` es de la biblioteca entera, deducido de una muestra: vale
 * para los que no dicen la suya, y para todos hasta que se lean.
 */
export function searchItems(
  items: MediaItem[],
  query: string,
  cameraModel?: string | null,
  details?: ReadonlyMap<string, ItemDetails> | null,
): MediaItem[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return items;

  const anyones = cameraModel != null && cameraModel.toLowerCase().includes(needle);
  if (anyones && !details) return items;

  return items.filter((item) => {
    const its = details?.get(item.id);
    return textOf(item, its).includes(needle) || (anyones && !its?.camera);
  });
}

/* Lo que se puede buscar de cada archivo, ya preparado. Rehacerlo en cada
 * tecla costaba 2 s con 50.000. Se va solo cuando el archivo se va. */
const texts = new WeakMap<MediaItem | ItemDetails, string>();

function textOf(item: MediaItem, details: ItemDetails | undefined): string {
  const key = details ?? item;
  let text = texts.get(key);
  if (text === undefined) {
    /* Un salto entre campos: nadie lo teclea, así que nada casa a caballo
     * entre el nombre y la fecha. */
    text = [item.path, item.fileName, details?.camera ?? "", ...datesOf(parseStamp(details?.takenAt) ?? item.modified)].join("\n").toLowerCase();
    texts.set(key, text);
  }
  return text;
}

/* Uno para todos: crearlo es lo caro, no usarlo. */
let formatter: Intl.DateTimeFormat | null = null;

/**
 * La fecha del archivo, como se puede teclear.
 *
 * Son dos formas, y las dos hacen falta:
 *
 *   - la ISO local (`2012-09-14`), que es la que deja buscar por año o
 *     por mes numérico escribiendo `2012` o `2012-09`;
 *   - la del idioma del sistema (`14 sept 2012`), que es la que deja
 *     buscar `sept` — el usuario busca por lo que ve, y lo que ve en la
 *     ficha lo formatea `Intl`.
 *
 * Sin fecha no hay ninguna. Escribir `2012` no debe sacar los archivos
 * de los que no se sabe cuándo son.
 */
function datesOf(modified: number | null): string[] {
  if (modified === null) return [];

  const date = new Date(modified);
  if (Number.isNaN(date.getTime())) return [];

  /* Local y no UTC: `toISOString` daría el día de ayer para una foto de
   * las once de la noche, y buscar por su fecha no la encontraría. */
  const iso = isoDay(modified);

  try {
    formatter ??= new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
    return [iso, formatter.format(date)];
  } catch {
    return [iso];
  }
}

/** Un día, como se teclea para buscarlo. */
export function isoDay(time: number): string {
  const date = new Date(time);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
