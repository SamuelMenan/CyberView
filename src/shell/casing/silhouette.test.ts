// @ts-expect-error Node types are intentionally absent from the frontend.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { rectSilhouette, skinSilhouette } from "./silhouette";

/* Las huellas de la silueta aprobada. No se actualizan para que un cambio
 * pase: si fallan, la forma de la ventana ha cambiado. */
const APPROVED = [
  { width: 734, height: 442, unit: 1, hash: "b4b886c67e49d585e639d33eeb500f35b9c24f1cf26a3205124674247fbd8d01" },
  { width: 1285, height: 774, unit: 1.75, hash: "401d9839496d0f4d8eff5415668e91a19a00e9aeb2352f8fbc7312368294d4b0" },
  { width: 1468, height: 884, unit: 2, hash: "6b8568d6df8e58def4e993ff1f7c2158d76b430b0363018c3eb418c9d3b5f831" },
  { width: 2019, height: 1216, unit: 2.75, hash: "f75670d9a599316cc86eced1aedc06347f9a05be55c1152fa320301d56860ee0" },
  { width: 2569, height: 1547, unit: 3.5, hash: "b8c761b06baa9b8f3de86d2deeb172a3f1b8e6dba8dcef91bd7192094ae5023b" },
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
