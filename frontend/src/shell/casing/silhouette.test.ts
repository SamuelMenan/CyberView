// @ts-expect-error Node types are intentionally absent from the frontend.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { rectSilhouette, skinSilhouette } from "./silhouette";

/* Las huellas de la silueta aprobada. No se actualizan para que un cambio
 * pase: si fallan, la forma de la ventana ha cambiado. La última vez fue a
 * petición de su dueño (30 dic 2026): una sola
 * separación en toda la carcasa, y el saliente de la derecha de WMP8. */
const APPROVED = [
  { width: 734, height: 442, unit: 1, hash: "82300991191bc95f947dc58a2080c706304e57f077369b07a7568400ba5bde74" },
  { width: 1285, height: 774, unit: 1.75, hash: "734089c3e6af5ac089aff447b47f56d9cf7125f223c34681a342c5217a61a7f0" },
  { width: 1468, height: 884, unit: 2, hash: "af8c82e580bf3754687ae114c3d80e7ebfd0a0e10f58a99428b6ccbb233a319e" },
  { width: 2019, height: 1216, unit: 2.75, hash: "add57bec4db68f81a6ce6fad8d779f4a67f2ede460b1d59783c8ff98809ed324" },
  { width: 2569, height: 1547, unit: 3.5, hash: "802ab5179489eba87059dd69d609e2983bfede624692ba1eca3bd5ea7745307b" },
];

describe("silhouette", () => {
  it.each(APPROVED)("is the approved shape at scale $unit", ({ hash, ...size }) => {
    const { outline, outlineEdge, upperPlate, topRim, transportSurface } = skinSilhouette(size);
    const print = JSON.stringify({ outline, outlineEdge, upper: upperPlate, rim: topRim, pill: transportSurface });
    expect(createHash("sha256").update(print).digest("hex")).toBe(hash);
  });

  it("is a plain rectangle at full size", () => {
    expect(rectSilhouette(APPROVED[1])).toEqual({
      outline: "M0 0 H1284 V773 H0 Z", outlineEdge: "", upperPlate: "", topRim: "", transportSurface: "",
    });
  });

  it("stays empty without a size and finite in small windows", () => {
    expect(skinSilhouette({ width: 0, height: 442, unit: 1 }).outline).toBe("");
    for (const [width, height] of [[110, 90], [734, 442], [1800, 900]]) {
      for (const path of Object.values(skinSilhouette({ width, height, unit: 1 }))) {
        expect(path).not.toMatch(/NaN|Infinity/);
      }
    }
  });
});
