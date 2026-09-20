/* Lo que hay que decidir antes de pintar nada.
 *
 * Solo una cosa por ahora: cuánto mide el aparato en esta pantalla.
 */

import { lockToChassis } from "./services/window";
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

  const { width, height } = chassisSize(scale);
  void lockToChassis(width, height).catch(() => {
    /* Silencioso: fuera de Tauri esto no existe, y ahí es donde se revisa
     * el sistema visual. Llenar la consola no ayudaría a nadie. */
  });
}
