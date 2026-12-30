/* La ficha del archivo seleccionado, en la forma que espera `PhotoDetails`.
 *
 * Dos trabajos: pedir el EXIF cuando cambia la selección, y traducir los
 * números a las cadenas del panel. `PhotoDetails` es presentación pura y
 * recibe todo hecho, así que la composición tiene que ocurrir en algún
 * sitio — aquí, y no dentro del componente, porque el componente se
 * quedó deliberadamente sin saber nada del dominio.
 *
 * El EXIF se cachea en memoria por archivo (`PLAN.md` §9): volver a una foto
 * ya mirada no vuelve a tocar el disco.
 */

import { useEffect, useState } from "react";

import { readMetadata } from "../../services/metadata";
import {
  formatAperture,
  formatDate,
  formatFocal,
  formatMegapixels,
  formatResolution,
  formatSize,
  formatTime,
  STRINGS,
} from "../../strings";
import type { MediaItem } from "../../types/media";
import type { ExifData, MediaMeta, MetaLabels } from "../../types/metadata";
import { Recent } from "../../utils/recent";

const EMPTY: MediaMeta = {};

/* Fuera del hook: la comparten la ficha y el visor, y sobrevive a cerrarlos. */
const read = new Recent<ExifData>(500);

/** La ruta sola no basta: dos tarjetas en la misma ranura la repiten. */
function keyOf(item: MediaItem): string {
  return `${item.path}|${item.size}|${item.modified}`;
}

/* "Hay dato" es una sola pregunta y se hace en un solo sitio.
 *
 * Aquí ponía `!== undefined` campo por campo, y era falso: lo que manda
 * Rust para un `Option::None` es **`null`**. El filtro lo dejaba pasar y
 * `formatAperture(null)` —`null.toFixed(1)`— tiraba el árbol de React
 * entero, o sea el programa. Ver la cabecera de `types/metadata.ts`.
 *
 * El tipo ya dice la verdad, así que el compilador no dejaría repetirlo;
 * esto está para que la pregunta se escriba una vez y no nueve. */
function has<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/* Exportada solo para la prueba. No es un atajo: es LA función donde un
 * `null` del otro lado tumbó el programa entero, y una función pura que
 * ya no se puede probar desde fuera es una que vuelve a romperse. */
export function compose(item: MediaItem, exif: ExifData | null): MediaMeta {
  const meta: MediaMeta = { fileSize: formatSize(item.size) };
  if (exif === null) return meta;

  /* Cada campo se pone solo si hay dato. Un `undefined` hace que
   * la ficha oculte la fila, que es lo que pide `PLAN.md` §9. */
  if (has(exif.make)) meta.make = exif.make;
  if (has(exif.model)) meta.model = exif.model;
  if (has(exif.iso)) meta.iso = String(exif.iso);
  if (has(exif.exposureTime)) meta.shutter = exif.exposureTime;
  if (has(exif.fNumber)) {
    meta.aperture = formatAperture(exif.fNumber);
    meta.fNumber = exif.fNumber;
  }
  if (has(exif.focalLength)) meta.focal = formatFocal(exif.focalLength);

  if (has(exif.width) && has(exif.height)) {
    meta.resolution = formatResolution(exif.width, exif.height);
    meta.megapixels = formatMegapixels(exif.width, exif.height);
  }

  if (has(exif.takenAt)) {
    meta.date = formatDate(exif.takenAt, exif.dateIsFallback);
    meta.time = formatTime(exif.takenAt);
  }

  return meta;
}

function labelsFor(exif: ExifData | null): MetaLabels {
  /* Mismo `null` que arriba: sin esto, un vídeo —que trae todos los
   * campos a null— titulaba la ficha CAMERA INFORMATION para enseñar
   * exactamente cero datos de cámara. */
  const hasCamera =
    exif !== null && (has(exif.make) || has(exif.model) || has(exif.iso));

  return {
    /* Sin datos de cámara el panel no se rompe: cambia de título y
     * enseña lo que sabe el sistema de archivos. */
    title: hasCamera ? STRINGS.meta.camera : STRINGS.meta.file,
    iso: STRINGS.meta.iso,
    shutter: STRINGS.meta.shutter,
    aperture: STRINGS.meta.aperture,
    focal: STRINGS.meta.focal,
    resolution: STRINGS.meta.resolution,
    size: STRINGS.meta.size,
    date: STRINGS.meta.date,
    time: STRINGS.meta.time,
    empty: STRINGS.meta.empty,
  };
}

export function useMetadata(item: MediaItem | null): {
  meta: MediaMeta;
  labels: MetaLabels;
  fields: NonNullable<ExifData["fields"]>;
  /** Mientras se lee esta foto, lo que se sabía de la anterior: guarda el
   * sitio para que la ficha no se encoja y se estire a cada paso. */
  previous: Pick<ExifData, "fields"> & { meta: MediaMeta } | null;
  /** Todavía no se sabe qué dice esta foto. */
  reading: boolean;
} {
  const [result, setResult] = useState<{ key: string; data: ExifData | null } | null>(null);
  const reading = item !== null && result?.key !== keyOf(item);
  const exif = item === null || reading || result === null ? null : result.data;

  useEffect(() => {
    if (item === null) {
      setResult(null);
      return;
    }

    const key = keyOf(item);
    const cached = read.get(key);
    if (cached !== undefined) {
      setResult({ key, data: cached });
      return;
    }

    /* Si el usuario cambia de foto antes de que llegue la respuesta, la
     * que llega tarde no debe pisar a la nueva. */
    let current = true;

    readMetadata(item.path)
      .then((data) => {
        read.set(key, data);
        if (current) setResult({ key, data });
      })
      /* Que no se pueda leer la ficha no es motivo para interrumpir al
       * usuario: el panel se queda con lo que sabe el escaneo. */
      .catch(() => {
        if (current) setResult({ key, data: null });
      });

    return () => {
      current = false;
    };
  }, [item]);

  return {
    meta: item === null ? EMPTY : compose(item, exif),
    labels: labelsFor(exif),
    fields: item === null ? [] : exif?.fields ?? [],
    previous: reading && result?.data ? { meta: compose(item, result.data), fields: result.data.fields } : null,
    reading,
  };
}
