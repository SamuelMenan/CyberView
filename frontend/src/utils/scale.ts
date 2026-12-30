/* Cuánto mide el aparato en esta pantalla.
 *
 * El chasis está medido en unidades de diseño —734 × 442— y `--cv-scale`
 * dice cuántos píxeles vale una unidad. De ahí sale el tamaño de la
 * ventana: no son dos números independientes que haya que mantener a
 * mano, uno es función del otro.
 *
 * # "Texto grande", y por qué NO hizo falta separar dos variables
 *
 * `tokens.light.css` avisaba desde la sesión 4: `--cv-scale` es a la vez
 * la escala de render y la perilla de accesibilidad, y "si algún día
 * hacen falta las dos cosas a la vez habrá que separar `--cv-zoom` de
 * `--cv-scale`".
 *
 * Al construirlo resultó que no. En este programa **todo** está en
 * unidades de diseño, así que agrandar el texto es agrandar el aparato —
 * no son dos efectos, es uno. Y el número final tiene que calcularse aquí
 * de todas formas, porque el tope no lo pone el usuario sino el monitor,
 * que solo conoce este módulo. Dos variables de CSS habrían sido dos
 * sitios donde escribir un producto que se calcula en uno.
 *
 * Lo que sí cambió es que la escala deja de ser función solo del monitor:
 * es función del monitor **y** del ajuste, con el monitor de árbitro.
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

/** Lo que la ventana pequeña deja alrededor para el metal que sale de la
 * silueta. Múltiplos de 4: a cualquier escala da píxeles enteros, y la
 * silueta no se mueve de donde estaba. */
export const HALO = { left: 20, bottom: 28 } as const;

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

/* Lo que llega a caber, para cuando "texto grande" pide más de lo
 * cómodo. No es 1.0: una ventana que toca los cuatro bordes del monitor
 * no parece una ventana, y abajo está la barra de tareas. */
const CEILING_FRACTION = 0.95;

/* Cuánto crece el aparato con "texto grande" encendido.
 *
 * Un cuarto más. Se queda corto de lo que pide un ajuste de
 * accesibilidad de verdad, y es lo que cabe sin que el chasis se salga de
 * un monitor de 1080 — que es el caso normal. En un monitor grande se
 * aplica entero; ver [`scaleForScreen`]. */
export const LARGE_TEXT_FACTOR = 1.25;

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
export function scaleForScreen(
  screenWidth: number,
  screenHeight: number,
  textScale = 1,
): number {
  if (!Number.isFinite(screenWidth) || !Number.isFinite(screenHeight)) return MIN_SCALE;
  if (screenWidth <= 0 || screenHeight <= 0) return MIN_SCALE;
  if (!Number.isFinite(textScale) || textScale <= 0) textScale = 1;

  const comfortable = Math.min(
    (screenWidth * WIDTH_FRACTION) / CHASSIS_DU.width,
    (screenHeight * HEIGHT_FRACTION) / CHASSIS_DU.height,
  );

  /* Lo que llega a caber. Con el texto a tamaño normal esto no ata nunca
   * —0.8 siempre es menos que 0.95— así que la fórmula de siempre sigue
   * dando lo de siempre. Solo aparece cuando el texto grande pide más
   * espacio del que hay. Cuenta la carcasa y no el metal: si no cabe todo,
   * son las puntas las que quedan fuera. */
  const ceiling = Math.min(
    (screenWidth * CEILING_FRACTION) / CHASSIS_DU.width,
    (screenHeight * CEILING_FRACTION) / CHASSIS_DU.height,
  );

  const snapped = Math.round(Math.min(comfortable * textScale, ceiling) / STEP) * STEP;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, snapped));
}

/**
 * El tamaño de la ventana para una escala: la carcasa y el sitio del metal.
 * Una unidad vale `scale` px.
 *
 * `tauri.conf.json` trae 1320×823 escritos a mano, que es esto mismo a
 * escala 1.75 — el SUELO. No es un duplicado que se pueda borrar: la
 * ventana tiene que existir con ALGÚN tamaño antes de que corra una línea
 * de JavaScript, y el formato no admite comentarios donde decirlo.
 *
 * Lo que sí importa es que ese número es solo el arranque. En un monitor
 * de 2560 la escala sale 2.75 y la ventana pide 2074×1293, así que
 * `startup.ts` ajusta la ventana ANTES de enseñarla. Se vio al revés: la
 * ventana nacía visible con ese tamaño y el aparato pintado a 2.75 dentro,
 * o sea desbordado, y así se quedaba hasta que algo disparaba un resize.
 */
export function chassisSize(scale: number): { width: number; height: number } {
  const body = bodySize(scale);
  return { width: body.width + HALO.left * scale, height: body.height + HALO.bottom * scale };
}

/** Solo la carcasa, que es lo que mide la silueta. */
export function bodySize(scale: number): { width: number; height: number } {
  return {
    width: Math.round(CHASSIS_DU.width * scale),
    height: Math.round(CHASSIS_DU.height * scale),
  };
}
