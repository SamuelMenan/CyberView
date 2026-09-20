/* La ficha del archivo seleccionado, en la forma que espera MetaPanel.
 *
 * Dos trabajos: pedir el EXIF cuando cambia la selección, y traducir los
 * números a las cadenas del panel. `MetaPanel` es presentación pura y
 * recibe todo hecho, así que la composición tiene que ocurrir en algún
 * sitio — aquí, y no dentro del componente, porque el componente se
 * quedó deliberadamente sin saber nada del dominio.
 *
 * El EXIF se cachea en memoria por ruta (`PLAN.md` §9): volver a una foto
 * ya mirada no vuelve a tocar el disco.
 */

import { useEffect, useRef, useState } from "react";

import type { MediaMeta, MetaLabels } from "../components/MetaPanel";
import { readMetadata } from "../services/metadata";
import {
  formatAperture,
  formatDate,
  formatFocal,
  formatMegapixels,
  formatResolution,
  formatSize,
  formatTime,
  STRINGS,
} from "../strings";
import type { MediaItem } from "../types/media";
import type { ExifData } from "../types/metadata";

const EMPTY: MediaMeta = {};

function compose(item: MediaItem, exif: ExifData | null): MediaMeta {
  const meta: MediaMeta = { fileSize: formatSize(item.size) };
  if (exif === null) return meta;

  /* Cada campo se pone solo si hay dato. Un `undefined` hace que
   * MetaPanel oculte la fila, que es lo que pide `PLAN.md` §9. */
  if (exif.make !== undefined) meta.make = exif.make;
  if (exif.model !== undefined) meta.model = exif.model;
  if (exif.iso !== undefined) meta.iso = String(exif.iso);
  if (exif.exposureTime !== undefined) meta.shutter = exif.exposureTime;
  if (exif.fNumber !== undefined) meta.aperture = formatAperture(exif.fNumber);
  if (exif.focalLength !== undefined) meta.focal = formatFocal(exif.focalLength);

  if (exif.width !== undefined && exif.height !== undefined) {
    meta.resolution = formatResolution(exif.width, exif.height);
    meta.megapixels = formatMegapixels(exif.width, exif.height);
  }

  if (exif.takenAt !== undefined) {
    meta.date = formatDate(exif.takenAt, exif.dateIsFallback);
    meta.time = formatTime(exif.takenAt);
  }

  return meta;
}

function labelsFor(exif: ExifData | null): MetaLabels {
  const hasCamera =
    exif !== null && (exif.make !== undefined || exif.model !== undefined || exif.iso !== undefined);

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
} {
  const [exif, setExif] = useState<ExifData | null>(null);
  const cache = useRef(new Map<string, ExifData>());

  useEffect(() => {
    if (item === null) {
      setExif(null);
      return;
    }

    const cached = cache.current.get(item.path);
    if (cached !== undefined) {
      setExif(cached);
      return;
    }

    /* Si el usuario cambia de foto antes de que llegue la respuesta, la
     * que llega tarde no debe pisar a la nueva. */
    let current = true;

    readMetadata(item.path)
      .then((data) => {
        cache.current.set(item.path, data);
        if (current) setExif(data);
      })
      /* Que no se pueda leer la ficha no es motivo para interrumpir al
       * usuario: el panel se queda con lo que sabe el escaneo. */
      .catch(() => {
        if (current) setExif(null);
      });

    return () => {
      current = false;
    };
  }, [item]);

  return {
    meta: item === null ? EMPTY : compose(item, exif),
    labels: labelsFor(exif),
  };
}
