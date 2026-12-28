/* La imagen de muestra, para revisar la interfaz sin Tauri.
 *
 * En el navegador nadie atiende `cvthumb://` ni `cvmedia://`. El modo de
 * demostración deja aquí con qué sustituirlos; la aplicación de verdad no
 * lo toca nunca. Así `services/` no sabe que existe `dev/`. */

type StandIn = (path: string) => string;

let current: StandIn | null = null;

export function setStandIn(make: StandIn | null): void {
  current = make;
}

/** La URL de muestra, o `null` si hay que pedir el archivo de verdad. */
export function standInFor(path: string): string | null {
  return current?.(path) ?? null;
}

/** Con imágenes de muestra no hay nada que sondear ni convertir. */
export function hasStandIn(): boolean {
  return current !== null;
}
