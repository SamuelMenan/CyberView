/* Lo que hay que decidir antes de pintar nada.
 *
 * Solo una cosa por ahora: cuánto mide el aparato en esta pantalla.
 */

import { lockToChassis, maximizeWindow } from "./services/window";
import { readPreferredMode } from "./services/windowPreference";
import { chassisSize, scaleForScreen } from "./utils/scale";

/**
 * Calcula la escala para este monitor, la aplica y ajusta la ventana.
 *
 * La parte CSS es **síncrona y va primero**: `--cv-scale` decide
 * `--cv-u`, o sea todas las medidas del programa, y aplicarla después de
 * montar repintaría el aparato entero a otro tamaño delante del usuario.
 *
 * El ajuste de ventana sí es asíncrono y puede fallar —en Chrome no hay
 * ventana que ajustar— y no pasa nada: el chasis ya está a su escala, y
 * lo único que se pierde es que la ventana lo encaje justo.
 */
export function applyChassisScale(): void {
  if (typeof window === "undefined") return;

  const scale = scaleForScreen(window.screen.width, window.screen.height);
  document.documentElement.style.setProperty("--cv-scale", String(scale));

  /* El modo con el que abrir: completo salvo que el usuario lo dejara en
   * mínimo la última vez. Se hace aquí, junto a la escala, porque los dos
   * deciden el tamaño de la ventana y hacerlos por separado daría un
   * salto visible al arrancar. */
  const { width, height } = chassisSize(scale);
  const opening = readPreferredMode() === "full" ? maximizeWindow() : lockToChassis(width, height);

  void opening.catch(() => {
    /* Silencioso: fuera de Tauri esto no existe, y ahí es donde se revisa
     * el sistema visual. Llenar la consola no ayudaría a nadie. */
  });
}
