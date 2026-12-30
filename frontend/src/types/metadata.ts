/* El espejo de `ExifData` en Rust.
 *
 * Todo opcional porque `PLAN.md` §9 dice que una fila sin dato se oculta,
 * no enseña un guion: un panel corto parece correcto, un panel de guiones
 * parece roto.
 *
 * Los números llegan sin formato. Que la apertura se escriba "F3.5" y la
 * focal "35 mm" es copy, y el copy vive en `strings.ts`.
 *
 * # `| null` y no `?`, que aquí costó la aplicación entera
 *
 * Un `Option::None` de Rust cruza serde como **`null`**, no como un campo
 * ausente. Esto declaraba `fNumber?: number` —"o hay número o no está el
 * campo"— así que el código de enfrente preguntaba `!== undefined`, un
 * `null` pasaba el filtro y `null.toFixed(1)` tumbaba React entero. Con
 * una ventana sin marco de sistema eso se ve como una mancha negra y muda;
 * hizo falta `dev/crash.tsx` para leer el error.
 *
 * No era raro ni de vídeo: un vídeo trae TODOS los campos a null, así que
 * fue el primero en enseñarlo, pero cualquier foto sin EXIF —una captura
 * de pantalla en PNG— hacía lo mismo.
 *
 * `types/media.ts` y `types/import.ts` ya lo declaraban así. El que se
 * salía del acuerdo era este archivo.
 */

export interface ExifData {
  /** Every tag interpreted by the EXIF reader; absent with older app binaries. */
  fields?: { tag: string; ifd: string; value: string }[];
  make: string | null;
  model: string | null;
  width: number | null;
  height: number | null;
  iso: number | null;
  /** Ya viene formateado: "1/250", o "2.5" si pasa del segundo. */
  exposureTime: string | null;
  fNumber: number | null;
  /** En milímetros. */
  focalLength: number | null;
  /**
   * Fecha local **ingenua**, `YYYY-MM-DDTHH:MM:SS`. El EXIF no lleva zona
   * horaria y Rust no inventa una, así que esto no es un instante UTC y
   * no debe tratarse como tal.
   */
  takenAt: string | null;
  /** La fecha salió del mtime, no del EXIF. Se marca con ° en la ficha. */
  dateIsFallback: boolean;
}

/** La ficha ya redactada. Un campo que falta es una fila que no sale. */
export type MediaMeta = {
  /* Identidad */
  make?: string;
  model?: string;
  /* Imagen */
  megapixels?: string;
  resolution?: string;
  fileSize?: string;
  /* Exposición */
  iso?: string;
  shutter?: string;
  aperture?: string;
  /** El número de la apertura, para abrir el diafragma. */
  fNumber?: number;
  focal?: string;
  /* Captura */
  date?: string;
  time?: string;
};

export type MetaLabels = {
  title: string;
  iso: string;
  shutter: string;
  aperture: string;
  focal: string;
  resolution: string;
  size: string;
  date: string;
  time: string;
  empty: string;
};

/** Lo que se lee de cada archivo después del escaneo, con calma. */
export interface ItemDetails {
  id: string;
  /** Hora local sin zona, como la escribió la cámara. */
  takenAt: string | null;
  width: number | null;
  height: number | null;
  camera: string | null;
  /** Segundos. */
  duration: number | null;
}

/** 64 barras por canal, de 0 a 1. */
export interface Histogram {
  red: number[];
  green: number[];
  blue: number[];
  light: number[];
}
