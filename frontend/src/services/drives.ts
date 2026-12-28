/* La fachada de las unidades.
 *
 * Regla de CLAUDE.md: `services/` es la única capa que llama a
 * `invoke()`. Un componente que importe `@tauri-apps/api` es un bug.
 *
 * # Por qué hay un comando Y un evento
 *
 * Parecen redundantes y no lo son. `listDrives()` es la foto de ahora
 * mismo, para el primer pintado: el sondeo de Rust tarda 2 segundos en
 * dar señales, y una pantalla que tarda 2 segundos en ver una tarjeta que
 * ya estaba puesta parece rota. A partir de ahí manda `drives:changed`,
 * que solo llega cuando el conjunto cambia de verdad.
 *
 * # Sin filtro por id, al revés que el escaneo
 *
 * `subscribeToScan` filtra por `scanId` porque puede haber dos escaneos
 * vivos. Aquí no: hay un solo sondeo en todo el programa y lo que emite
 * es el estado completo, no un incremento. El último evento que llega es
 * la verdad, y los anteriores no hacen falta.
 */

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { Drive } from "../types/media";
import { DRIVE_EVENTS, type DrivesChanged } from "../types/ipc";
import { toCvError } from "./errors";

/**
 * Las unidades montadas ahora mismo.
 *
 * No rechaza por una unidad ilegible: Rust devuelve lo que pudo leer, que
 * es la misma regla que el escaneo — un fallo por entrada nunca aborta la
 * operación entera.
 */
export async function listDrives(): Promise<Drive[]> {
  try {
    return await invoke<Drive[]>("list_drives");
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

export async function detectCamera(mount: string): Promise<string | null> {
  try {
    return await invoke<string | null>("detect_camera", { mount });
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

/**
 * Escucha los cambios del conjunto de unidades.
 *
 * Devuelve el `unlisten`, que hay que llamar: un oyente suelto sobrevive
 * al componente que lo creó.
 */
export async function subscribeToDrives(
  onChanged: (drives: Drive[]) => void,
): Promise<UnlistenFn> {
  return listen<DrivesChanged>(DRIVE_EVENTS.changed, (event) => {
    onChanged(event.payload.drives);
  });
}

/**
 * Las que la interfaz enseña como tarjeta: extraíbles y con `DCIM`.
 *
 * Vive aquí y no en el componente porque la regla es de producto, no de
 * pantalla, y la repiten el panel de origen y el menú `Open Camera`.
 * Espejo de `Drive::is_camera_card` en Rust.
 */
export function cameraCards(drives: Drive[]): Drive[] {
  return drives.filter((drive) => drive.removable && drive.hasDcim);
}
