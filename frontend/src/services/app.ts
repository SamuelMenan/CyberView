import { getVersion } from "@tauri-apps/api/app";

/** La versión del programa instalado. `null` si no se puede saber. */
export async function appVersion(): Promise<string | null> {
  try {
    return await getVersion();
  } catch {
    return null;
  }
}
