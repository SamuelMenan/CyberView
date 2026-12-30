import { expect, it } from "vitest";
import { planCasing } from "./plan";
import { skinSilhouette } from "./silhouette";

type Point = [number, number];

/** El trazo (M, L, C, A de cuarto, H, V) convertido en polígono. */
function flatten(d: string): Point[] {
  const out: Point[] = [];
  let [x, y]: Point = [0, 0];
  for (const [, kind, tail] of d.matchAll(/([MLHVCAZ])([^MLHVCAZ]*)/g)) {
    const v = tail.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (kind === "C") {
      const [x0, y0] = [x, y];
      for (let i = 1; i <= 24; i += 1) {
        const t = i / 24, s = 1 - t;
        out.push([s ** 3 * x0 + 3 * s * s * t * v[0] + 3 * s * t * t * v[2] + t ** 3 * v[4],
          s ** 3 * y0 + 3 * s * s * t * v[1] + 3 * s * t * t * v[3] + t ** 3 * v[5]]);
      }
      [x, y] = [v[4], v[5]];
    } else if (kind === "A") {
      /* Por la cuerda: en un arco que sobresale el polígono queda por
       * dentro, así que el test solo puede pecar de estricto. */
      [x, y] = [v[5], v[6]];
      out.push([x, y]);
    } else if (kind !== "Z") {
      if (kind === "H") x = v[0]; else if (kind === "V") y = v[0]; else [x, y] = [v[0], v[1]];
      out.push([x, y]);
    }
  }
  return out;
}

function inside([px, py]: Point, shape: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i, i += 1) {
    const [ax, ay] = shape[i], [bx, by] = shape[j];
    if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

/* Fuera de la silueta no hay ventana: lo que asome sale cortado. */
it.each([1.75, 2, 2.75, 3.5])("keeps every slot inside the silhouette at ×%s", (unit) => {
  const size = { width: Math.round(734 * unit), height: Math.round(442 * unit), unit };
  const shape = flatten(skinSilhouette(size).outline);
  const { slots } = planCasing({ ...size, mode: "min", readout: true, side: true });
  for (const name of ["tiles", "rail", "stage", "side", "status", "brand"] as const) {
    const { x, y, width, height } = slots[name]!;
    for (const point of [[x, y], [x + width, y], [x, y + height], [x + width, y + height]] as Point[]) {
      expect(inside(point, shape), `${name} ${point}`).toBe(true);
    }
  }
  /* Los redondos, por su círculo y no por su caja. */
  for (const name of ["orb", "windowButtons", "search"] as const) {
    const { x, y, width, height } = slots[name]!;
    const r = height / 2;
    for (const cx of [x + r, x + width - r]) for (let a = 0; a < 12; a += 1) {
      const point: Point = [cx + r * Math.cos((a * Math.PI) / 6), y + r + r * Math.sin((a * Math.PI) / 6)];
      expect(inside(point, shape), `${name} ${point}`).toBe(true);
    }
  }
});
