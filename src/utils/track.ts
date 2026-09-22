/* Dónde se ha pulsado dentro de una barra, en fracción de su ancho.
 *
 * Lo usan las dos barras del pie —la de búsqueda y la del volumen— y por
 * eso está aquí y no dentro de una de ellas. Son cuatro líneas, pero son
 * cuatro líneas con una trampa: hay que medir sobre la CAJA REAL del
 * control y no sobre la ventana, porque estas barras viven dentro de un
 * chasis desplazado y escalado, y ahí `clientX` a secas no dice nada.
 *
 * Copiarlas en el segundo sitio habría sido garantizar que el día que se
 * arregle un borde solo se arregle en uno.
 */

export interface TrackEvent {
  clientX: number;
  currentTarget: { getBoundingClientRect: () => { left: number; width: number } };
}

/** 0–1, ya recortada. `null` si la barra todavía no tiene ancho. */
export function fractionAt(event: TrackEvent): number | null {
  const box = event.currentTarget.getBoundingClientRect();
  if (box.width === 0) return null;
  return clampFraction((event.clientX - box.left) / box.width);
}

export function clampFraction(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/* Lo que mueve una flecha en el mando del volumen.
 *
 * Aquí porque lo usan dos sitios: el propio mando y las flechas del visor,
 * que a pantalla completa son el único camino. Con 5 % son veinte pasos de
 * extremo a extremo — fino de sobra para ajustar, corto de sobra para no
 * cansar— y con dos constantes sueltas, tarde o temprano una se queda en
 * 5 y la otra en 10. */
export const VOLUME_STEP = 0.05;
