/* Los tipos que cruzan el IPC, en el lado de TypeScript.
 *
 * Son el espejo de `src-tauri/src/filesystem/scanner.rs` y
 * `media/formats.rs`. Rust serializa en camelCase (`#[serde(rename_all =
 * "camelCase")]`), así que `file_name` llega como `fileName` — esa
 * traducción ocurre en Rust y aquí solo se declara el resultado.
 *
 * Esto NO es una segunda fuente de verdad: la lista de extensiones vive
 * solo en Rust y se pide con `getSupportedFormats()`. Aquí se declara la
 * *forma* de los datos, no su contenido. Escribir `const IMAGES = [...]`
 * en este archivo sería el bug que AGENTS.md prohíbe.
 */

/** Los tres estados del SPEC §8. */
export type MediaKind = "image" | "video" | "unsupported";

export interface MediaItem {
  /** blake3 corto de la ruta absoluta. Estable entre escaneos. */
  id: string;
  path: string;
  fileName: string;
  size: number;
  /** Milisegundos desde el epoch, o `null` si el sistema no lo da. */
  modified: number | null;
  kind: MediaKind;
  /** De 1 a 5, o 0 sin puntuar. */
  rating: number;
  /** Cuartos de vuelta a la derecha con los que se enseña: 0 a 3. */
  turns: number;
  /** Ya se copió al PC alguna vez. */
  imported: boolean;
}

export interface ScanTotals {
  dirs: number;
  files: number;
  bytes: number;
  /** Entradas que fallaron: el "3 folders skipped" de la barra. */
  skipped: number;
  cancelled: boolean;
}

export interface SupportedFormats {
  images: string[];
  videos: string[];
}

/**
 * Una unidad montada. Espejo de `filesystem/drives.rs`.
 *
 * `hasDcim` es lo único que distingue una tarjeta de un pendrive, y solo
 * se mira en lo extraíble — `SPEC.md` §27: *do not assume every removable
 * drive is a camera*. El modelo de la cámara no está aquí porque no se
 * sabe todavía: sale del EXIF después de escanear, o no sale.
 */
export interface Drive {
  /** La raíz montada, `E:\`. Es también el identificador. */
  mount: string;
  /** La etiqueta del volumen, o `null` si está vacía. */
  label: string | null;
  total: number;
  available: number;
  removable: boolean;
  hasDcim: boolean;
}
