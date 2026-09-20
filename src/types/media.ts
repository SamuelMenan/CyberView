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
 * en este archivo sería el bug que CLAUDE.md prohíbe.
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
