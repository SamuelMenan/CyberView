import { describe, expect, it } from "vitest";
import { shifted, windowOutline } from "./metal";
import { skinSilhouette } from "./silhouette";
import { bodySize, chassisSize, HALO } from "../../utils/scale";

const numbers = (path: string) => (path.match(/-?[\d.]+/g) ?? []).map(Number);

describe("el recorte de la ventana", () => {
  it("corre la silueta sin cambiarle nada más", () => {
    expect(shifted("M1 2H3V4L5 6C1 2 3 4 5 6A7 7 0 0 1 8 9Z", 10))
      .toBe("M11 2H13V4L15 6C11 2 13 4 15 6A7 7 0 0 1 18 9Z");
  });

  it("la silueta va entera, y las garras caben en la ventana", () => {
    for (const unit of [1.75, 2, 2.75, 3.5]) {
      const body = skinSilhouette({ ...bodySize(unit), unit }).outline;
      const [first, claws] = windowOutline(body, unit).split(/(?=M)/) as [string, string];
      expect(first).toBe(shifted(body, HALO.left * unit));
      const { width, height } = chassisSize(unit);
      const points = numbers(claws);
      points.forEach((value, i) => {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(i % 2 ? height : width);
      });
    }
  });

  it("los dos trazos giran igual: si no, Windows los restaría", () => {
    const claws = numbers(windowOutline("M0 0Z", 1).split("M").pop()!);
    let area = 0;
    for (let i = 0; i < claws.length; i += 2) {
      const j = (i + 2) % claws.length;
      area += claws[i]! * claws[j + 1]! - claws[j]! * claws[i + 1]!;
    }
    expect(area).toBeGreaterThan(0);
  });

  it("sin silueta no hay recorte", () => expect(windowOutline("", 2)).toBe(""));
});
