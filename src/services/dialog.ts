/* El selector de carpeta nativo.
 *
 * `PLAN.md` §4: es el único modo correcto en Windows. Un selector
 * dibujado por nosotros no conoce las unidades de red, ni las bibliotecas
 * del usuario, ni los permisos.
 *
 * Vive en `services/` como todo lo que cruza a Rust, aunque aquí el
 * puente lo ponga un plugin y no un comando nuestro. La regla es la
 * frontera, no quién escribió el otro lado.
 */

import { open } from "@tauri-apps/plugin-dialog";

import { toCvError } from "./errors";

/**
 * Abre el selector y devuelve la carpeta elegida, o `null` si el usuario
 * canceló.
 *
 * Cancelar **no** es un error: es una respuesta. Distinguirlos aquí evita
 * que la vista tenga que interpretar una excepción para saber que el
 * usuario simplemente cambió de idea.
 */
export async function chooseFolder(): Promise<string | null> {
  try {
    const selected = await open({ directory: true, multiple: false });
    return typeof selected === "string" ? selected : null;
  } catch (rejection) {
    throw toCvError(rejection);
  }
}
