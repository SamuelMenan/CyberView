/* El metal derretido: la pieza de cromo que nace en la esquina del logo.
 *
 * Son imágenes, hechas en 3D: un degradado no refleja nada. En la ventana
 * pequeña sale de la silueta, y a tamaño completo cabe entero en su rincón.
 * Las medidas van en unidades de diseño, desde la esquina de la carcasa. */

import { HALO } from "../../utils/scale";
import type { Rect } from "./plan";
import { n } from "./silhouette";

/** Lo que cubre `garras.webp`. */
const CLAWS = { x: -HALO.left, y: 254, width: 360, height: 216 } as const;
/** `nudo.webp`, y dónde tiene el hueco para el logo. */
const KNOT = { width: 88, height: 86.4, eye: 44.8 } as const;

/** El contorno de las garras, sacado de la propia imagen y con un píxel de
 * más. Va en el sentido de la silueta y empieza dentro de ella: así la línea
 * que une los dos trazos no se ve. */
const EDGE = "57.5,363 66.5,360.5 73.5,360.5 81.5,363 83.5,365 88.5,367 91.5,365.5 94,362.5 96,361.5 101,361 104.5,362.5 107,365 109,369 110,373.5 110,387 108.5,401 107,407 107,415.5 105.5,417 105.5,419.5 110.5,432.5 114,436 119,439 128,439 132,440.5 139,441.5 175,441 192,440 201,438 215,438.5 246.5,436 257,434.5 274.5,430.5 289,428.5 325.5,426.5 330.5,426.5 330.5,428 285,435 259,443 237.5,447.5 236.5,448 237,449 245.5,451 260,451 272,449 282.5,448.5 282.5,450 255,456.5 235,457 217,455 208,452.5 201.5,452 165,455 164,455.5 164,456.5 167,458 177.5,460 206.5,459.5 206.5,461 203.5,462 178,466.5 164.5,466.5 152,464 147.5,462 145.5,462 144.5,461 139.5,460 133,456.5 121,453 105.5,446 101.5,447.5 94.5,454.5 81.5,461.5 55.5,461.5 35,457 35,455.5 37.5,455 57.5,455 60.5,454 60,452.5 46.5,444.5 40,443.5 31.5,445 31,443 40,438.5 48,438 74.5,448 78,448 83.5,446 87,442.5 88.5,439.5 89.5,427.5 88.5,423 85.5,416.5 82,413 77.5,411 67,411 55,414 45,419 38.5,421 27,421 24,420 14.5,421 7,424.5 -1,432 -6.5,442 -10.5,457.5 -12.5,458 -13,457 -13,437 -10.5,427.5 -7.5,421 0,411 1,411 6,406.5 14,403 15.5,401.5 13.5,399 10.5,398 10,397 6,395.5 3.5,393 2.5,393 -3,387.5 -6,381.5 -7,381 -10.5,372 -11.5,366.5 -11.5,349 -9.5,349 -7,360.5 -4,368.5 -3,369 0,374.5 2,376 2,377 3.5,377.5 3.5,378.5 4.5,378.5 8.5,382.5 17.5,387 27.5,390 37,388.5 39,387.5 43.5,387.5 44,385.5 41.5,382 39.5,381.5 39,380.5 37,380 33,376.5 32,376.5 24.5,367.5 20.5,359.5 18.5,351.5 18,344.5 15,336 8,332 4.5,331 4,330 -1.5,327 -6.5,322 -8.5,318.5 -10.5,308.5 -10.5,307 -8.5,307 -5,315 -2,318.5 7,323.5 14,325 15.5,324 15.5,320 11,309.5 7.5,306 7.5,305 5.5,303 4.5,303 1,299 0,299 -8,292.5 -14.5,290.5 -14.5,288.5 -6.5,287.5 -0.5,289 10,294.5 14,298 15,298 16.5,300 20,301 22.5,291 25,263.5 27,263 29,281 29.5,309 31,320 33.5,329.5 34.5,350 36.5,354.5 39,357 46.5,358 53,361 54.5,362.5";
const POINTS = EDGE.split(" ").map((pair) => pair.split(",").map(Number) as [number, number]);

/** Corre un trazado en horizontal. Vale para lo que usa la silueta: M, L, H, V, C y A. */
export function shifted(path: string, dx: number): string {
  return path.replace(/([MLHVCA])([^A-Za-z]*)/g, (_, command: string, rest: string) => {
    const values = (rest.match(/-?[\d.]+/g) ?? []).map(Number);
    const isX = (i: number) => command === "H" || (command === "A" ? i % 7 === 5 : command !== "V" && i % 2 === 0);
    return command + values.map((value, i) => n(isX(i) ? value + dx : value)).join(" ");
  });
}

/** Por dónde se recorta la ventana: la silueta y, además, las garras. */
export function windowOutline(silhouette: string, unit: number): string {
  if (!silhouette) return "";
  const left = HALO.left * unit;
  const claws = POINTS.map(([x, y]) => `${n(x * unit + left)} ${n(y * unit)}`).join("L");
  return `${shifted(silhouette, left)}M${claws}Z`;
}

/** Dónde va la imagen, desde la esquina de la carcasa. */
export function metalRect(shaped: boolean, unit: number, brand: Rect | undefined): Rect | null {
  if (shaped) return { x: CLAWS.x * unit, y: CLAWS.y * unit, width: CLAWS.width * unit, height: CLAWS.height * unit };
  if (!brand) return null;
  return {
    x: brand.x + brand.width / 2 - KNOT.eye * unit,
    y: brand.y + brand.height / 2 - KNOT.eye * unit,
    width: KNOT.width * unit,
    height: KNOT.height * unit,
  };
}
