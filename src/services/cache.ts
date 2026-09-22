/* La caché de miniaturas, para Tools → Cache.
 *
 * Regla de CLAUDE.md: `services/` es la única capa que llama a
 * `invoke()`. Los comandos existen desde que se construyó la purga de
 * arranque (`commands/cache.rs`); lo que faltaba era la pantalla.
 */

import { invoke } from "@tauri-apps/api/core";

import { toCvError } from "./errors";

export interface CacheReport {
  /** Lo que ocupa ahora mismo, en bytes. */
  thumbs: number;
  /** El techo de `PLAN.md` §8, 512 MB. La purga de arranque lo aplica. */
  thumbsBudget: number;
}

export async function cacheReport(): Promise<CacheReport> {
  try {
    return await invoke<CacheReport>("cache_report");
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

/**
 * La vacía entera.
 *
 * Es el único borrado que la interfaz ofrece, y borra lo más inocuo que
 * hay en el programa: archivos que se regeneran solos mirando la galería.
 * No toca ni la tarjeta —que es de solo lectura por invariante— ni lo
 * importado.
 */
export async function clearThumbCache(): Promise<void> {
  try {
    await invoke("clear_thumb_cache");
  } catch (rejection) {
    throw toCvError(rejection);
  }
}
