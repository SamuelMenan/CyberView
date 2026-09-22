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
 * La de captura de verdad está en el EXIF, y el EXIF **no se lee al
 * escanear** (`PLAN.md` §6: triplicaría el tiempo). Lo que hay es el
 * `mtime` del sistema de archivos.
 *
 * Para lo que este programa hace, son lo mismo. Una cámara escribe el
 * archivo en el momento de disparar y nadie lo vuelve a tocar: la tarjeta
 * es de solo lectura por invariante, y la copia de importación restaura el
 * `mtime` original justamente para que esto siga siendo cierto en destino.
 * Donde se separan es en un archivo que pasó por un PC y se reescribió, y
 * ese caso no es el de una tarjeta recién sacada de la cámara.
 *
 * Si algún día hace falta la fecha EXIF aquí, el sitio es este y el coste
 * es leer 20 cabeceras por lote, no un rediseño.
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
  /* Sin fecha, al final. No es "el más antiguo": es que no se sabe, y
   * colocarlo en el epoch lo mandaría al fondo fingiendo un dato que no
   * existe. Que quede al final es lo mismo por fuera y honesto por
   * dentro. */
  if (a.modified === null || b.modified === null) {
    if (a.modified === b.modified) return a.fileName.localeCompare(b.fileName);
    return a.modified === null ? 1 : -1;
  }

  if (a.modified !== b.modified) return b.modified - a.modified;

  return a.fileName.localeCompare(b.fileName);
}
