import { invoke } from "@tauri-apps/api/core";

/** Deja constancia en el registro local. Nunca falla: quien llama ya está
 * contando un fallo, y no hay nada que hacer con otro. */
export async function logProblem(place: string, detail: string): Promise<void> {
  try {
    await invoke("log_problem", { place, detail });
  } catch {
    // Sin registro el programa sigue igual.
  }
}
