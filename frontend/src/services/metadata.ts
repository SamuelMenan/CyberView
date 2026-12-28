/* La ficha de un archivo.
 *
 * `services/` otra vez: es la única capa que llama a `invoke()`.
 *
 * Rechaza solo si la ruta no se puede abrir. Que no haya EXIF **no** es
 * un fallo — llega un objeto con los campos vacíos — porque una foto sin
 * EXIF es una foto, no un error.
 */

import { invoke } from "@tauri-apps/api/core";

import type { ExifData } from "../types/metadata";
import { toCvError } from "./errors";

export async function readMetadata(path: string): Promise<ExifData> {
  try {
    return await invoke<ExifData>("read_metadata", { path });
  } catch (rejection) {
    throw toCvError(rejection);
  }
}
