/* Recortar la ventana a la silueta.
 *
 * La geometría vive en `ShellFrame`, que es quien la dibuja. Aquí solo se
 * aplana a una polilínea y se manda: reimplementar las curvas en Rust
 * daría dos siluetas que se separarían en cuanto alguien tocara una.
 */

import { invoke } from "@tauri-apps/api/core";

import { toCvError } from "./errors";

export interface ShapePoint {
  x: number;
  y: number;
}

/* Cada cuántos píxeles de recorrido se toma un punto.
 *
 * El canto de una región GDI sale dentado igualmente —no hay suavizado—,
 * así que bajar de 2px no compra nitidez, solo puntos. A 2px una silueta
 * de ~3000px de contorno son unos 1500 vértices, que `CreatePolygonRgn`
 * digiere sin notarlo. */
const STEP_PX = 2;

/**
 * Convierte un `<path>` de SVG en la polilínea que Win32 necesita.
 *
 * Usa `getTotalLength` y `getPointAtLength`, que es el propio navegador
 * aplanando sus curvas — el mismo motor que las pinta, así que el
 * contorno recortado y el dibujado no pueden discrepar.
 *
 * `scale` lleva de píxeles CSS a físicos: Win32 razona en píxeles del
 * dispositivo, y en un monitor al 150 % una silueta sin escalar recortaría
 * dos tercios de la ventana.
 *
 * `offset` es la traslación del `<g>` que contiene al trazado.
 * `getPointAtLength` devuelve coordenadas en el sistema del PROPIO path e
 * ignora la transformación del padre, así que sin esto la región queda
 * desplazada respecto a lo pintado. Medio píxel basta para que el
 * contorno se recorte por la mitad en todo el perímetro y se vea más fino
 * que el filo que lleva al lado.
 */
export function flattenPath(
  path: SVGPathElement,
  scale: number,
  offset = 0,
): ShapePoint[] {
  const total = path.getTotalLength();
  if (!Number.isFinite(total) || total <= 0) return [];

  const count = Math.max(3, Math.ceil(total / STEP_PX));
  const points: ShapePoint[] = [];

  for (let i = 0; i < count; i += 1) {
    const at = path.getPointAtLength((i / count) * total);
    points.push({ x: (at.x + offset) * scale, y: (at.y + offset) * scale });
  }

  return points;
}

/**
 * Aplica el recorte.
 *
 * Un fallo aquí **no es fatal**: la ventana se queda rectangular, que es
 * feo pero funciona. Peor sería no arrancar por no poder recortar.
 */
export async function setWindowShape(points: ShapePoint[]): Promise<void> {
  try {
    await invoke("set_window_shape", { points });
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

/**
 * Devuelve la ventana a su rectángulo.
 *
 * Es lo que toca al ir a tamaño completo: ahí la ventana sí es una caja,
 * y dejar la silueta la mostraría estirada y recortada sobre un contenido
 * que ya no la necesita.
 */
export async function clearWindowShape(): Promise<void> {
  try {
    await invoke("clear_window_shape");
  } catch (rejection) {
    throw toCvError(rejection);
  }
}
