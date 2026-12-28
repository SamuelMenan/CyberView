/* La rejilla de diseño, medida en píxeles reales.
 *
 * Todo el chasis está expresado en **unidades de diseño** sobre `--cv-u`,
 * y una unidad no es un píxel: `--cv-u` vale `1rem / 11` y el `font-size`
 * de la raíz es `11px * --cv-scale`, así que hoy una unidad son 1,75px.
 *
 * Quien necesite píxeles —pedir una miniatura del tamaño exacto, calcular
 * cuántas celdas caben en una fila— tiene que pasar por aquí. Codificar
 * 1,75 en un componente rompería "texto grande" de Settings en silencio,
 * porque esa perilla multiplica `--cv-scale` y nadie volvería a mirar
 * este número.
 */

/**
 * Cuántos píxeles CSS mide una unidad de diseño.
 *
 * Se mide en vez de leer la variable: `getComputedStyle` devuelve
 * `calc(1rem / 11)` sin resolver para una propiedad personalizada, así
 * que el `font-size` de la raíz es la vía fiable.
 */
export function designUnitPx(): number {
  if (typeof document === "undefined") return 1;
  const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(rootFontSize) && rootFontSize > 0 ? rootFontSize / 11 : 1;
}

/** Unidades de diseño a píxeles CSS. */
export function du(units: number): number {
  return units * designUnitPx();
}
