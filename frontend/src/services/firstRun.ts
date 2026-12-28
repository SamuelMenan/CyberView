/* Si es la primera vez que se abre el programa en este equipo. */
const KEY = "cv.welcomed";

/** Contesta que sí una sola vez. */
export function isFirstRun(): boolean {
  try {
    if (localStorage.getItem(KEY) !== null) return false;
    localStorage.setItem(KEY, "1");
    return true;
  } catch {
    /* Sin dónde apuntarlo saludaría siempre: mejor no saludar. */
    return false;
  }
}
