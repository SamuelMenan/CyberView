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
 * El polígono aproxima la curva con cuerdas de este paso. A 1px se
 * duplican los vértices (~3.000 para una silueta de ~3.000px de contorno,
 * muy por debajo del tope de 20.000 de shape.rs) y se parten los escalones
 * por la mitad. */
const STEP_PX = 1;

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
 * `offset` es la traslación aplicada al trazado (0 por defecto).
 * `getPointAtLength` devuelve coordenadas en el sistema del PROPIO path.
 * Con el trazo interior de la silueta ya no se requiere desplazamiento
 * (offset = 0), haciendo coincidir la región con lo dibujado.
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
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  try {
    await invoke("set_window_shape", { points });
    if (
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("edge") === "1"
    ) {
      const dt = typeof performance !== "undefined" ? performance.now() - t0 : 0;
      console.log(
        `[edge] setWindowShape: ${points.length} vértices en ${dt.toFixed(2)}ms`,
      );
    }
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
