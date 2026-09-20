/* El espejo de `ExifData` en Rust.
 *
 * Todo opcional porque `PLAN.md` §9 dice que una fila sin dato se oculta,
 * no enseña un guion: un panel corto parece correcto, un panel de guiones
 * parece roto.
 *
 * Los números llegan sin formato. Que la apertura se escriba "F3.5" y la
 * focal "35 mm" es copy, y el copy vive en `strings.ts`.
 */

export interface ExifData {
  make?: string;
  model?: string;
  width?: number;
  height?: number;
  iso?: number;
  /** Ya viene formateado: "1/250", o "2.5" si pasa del segundo. */
  exposureTime?: string;
  fNumber?: number;
  /** En milímetros. */
  focalLength?: number;
  /**
   * Fecha local **ingenua**, `YYYY-MM-DDTHH:MM:SS`. El EXIF no lleva zona
   * horaria y Rust no inventa una, así que esto no es un instante UTC y
   * no debe tratarse como tal.
   */
  takenAt?: string;
  /** La fecha salió del mtime, no del EXIF. Se marca con ° en la ficha. */
  dateIsFallback: boolean;
}
