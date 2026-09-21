/* Cuánto mide el aparato en esta pantalla.
 *
 * El chasis está medido en unidades de diseño —734 × 442— y `--cv-scale`
 * dice cuántos píxeles vale una unidad. De ahí sale el tamaño de la
 * ventana: no son dos números independientes que haya que mantener a
 * mano, uno es función del otro.
 *
 * # Por qué se deriva del monitor
 *
 * El modo mínimo es una skin de tamaño fijo, como las de WMP: no se
 * redimensiona mientras se usa. Pero "fijo" no puede significar "el mismo
 * número de píxeles en todos los monitores" — 1285 px es dos tercios de
 * una pantalla de 1920 y la mitad de una de 2560, así que el mismo
 * aparato se siente bien en una y perdido en la otra.
 *
 * Así que se calcula una vez al arrancar y ya no se mueve. Sigue siendo
 * fijo; lo que cambia es respecto a qué.
 */

/** Las medidas del chasis, de `referenciafinal copy.jpg`. */
export const CHASSIS_DU = { width: 734, height: 442 } as const;

/* Qué parte de la pantalla ocupa.
 *
 * Cuatro quintos del ancho. Pasó por dos tercios y por tres cuartos, y en
 * un monitor grande seguía quedándose corto: la referencia es una ventana
 * que convive con otras cosas, pero no una pastilla perdida en una
 * esquina del escritorio.
 *
 * La altura va por encima del ancho porque abajo está la barra de tareas
 * y arriba no hay nada que esquivar. Aun así deja unos 200px libres en un
 * monitor de 1440, que es sitio de sobra para ella. */
const WIDTH_FRACTION = 0.8;
const HEIGHT_FRACTION = 0.85;

/* Suelo: por debajo de esto el texto de 11px deja de leerse y los
 * biseles de 1px se comen el diseño. Es además la escala con la que se
 * construyó todo en la sesión 4. */
const MIN_SCALE = 1.75;

/* Techo: más allá, el aparato se vuelve una parodia de sí mismo en un
 * monitor 4K en vez de un programa. */
const MAX_SCALE = 3.5;

/* Se redondea a cuartos para que una unidad de diseño valga un número
 * previsible de píxeles y dos capturas del mismo diseño en pantallas
 * parecidas den lo mismo. */
const STEP = 0.25;

/**
 * La escala que le toca a una pantalla.
 *
 * Manda la dimensión más apretada: de nada sirve encajar a lo ancho si
 * luego el pie se sale por abajo.
 *
 * 1.75 —la escala con la que se diseñó todo— es además el suelo, así que
 * en pantallas pequeñas el aparato mide lo que siempre midió.
 */
export function scaleForScreen(screenWidth: number, screenHeight: number): number {
  if (!Number.isFinite(screenWidth) || !Number.isFinite(screenHeight)) return MIN_SCALE;
  if (screenWidth <= 0 || screenHeight <= 0) return MIN_SCALE;

  const byWidth = (screenWidth * WIDTH_FRACTION) / CHASSIS_DU.width;
  const byHeight = (screenHeight * HEIGHT_FRACTION) / CHASSIS_DU.height;

  const snapped = Math.round(Math.min(byWidth, byHeight) / STEP) * STEP;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, snapped));
}

/**
 * El tamaño de la ventana para una escala. Una unidad vale `scale` px.
 *
 * `tauri.conf.json` trae 1285×774 escritos a mano, que es esto mismo a
 * escala 1.75 — el SUELO. No es un duplicado que se pueda borrar: la
 * ventana tiene que existir con ALGÚN tamaño antes de que corra una línea
 * de JavaScript, y el formato no admite comentarios donde decirlo.
 *
 * Lo que sí importa es que ese número es solo el arranque. En un monitor
 * de 2560 la escala sale 2.75 y el chasis pide 2019×1216, así que
 * `startup.ts` ajusta la ventana ANTES de enseñarla. Se vio al revés: la
 * ventana nacía visible a 1285×774 con el aparato pintado a 2.75 dentro,
 * o sea desbordado, y así se quedaba hasta que algo disparaba un resize.
 */
export function chassisSize(scale: number): { width: number; height: number } {
  return {
    width: Math.round(CHASSIS_DU.width * scale),
    height: Math.round(CHASSIS_DU.height * scale),
  };
}
