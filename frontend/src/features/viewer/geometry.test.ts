import { describe, expect, it } from "vitest";
import { clampPan, fitScale, rotatedSize, stretchPan, visibleArea, zoomAt } from "./geometry";

describe("photo viewport geometry", () => {
  it.each([[4000, 3000], [3000, 4000], [6000, 1000], [640, 480]])("fits all four edges of %s × %s", (width, height) => {
    for (const viewport of [{ width: 320, height: 180 }, { width: 755, height: 459 }, { width: 1920, height: 1080 }]) {
      const scale = fitScale({ width, height }, viewport);
      expect(width * scale).toBeLessThanOrEqual(viewport.width + 0.00001);
      expect(height * scale).toBeLessThanOrEqual(viewport.height + 0.00001);
      expect(clampPan({ x: 900, y: -900 }, { width, height }, viewport, scale)).toEqual({ x: 0, y: 0 });
    }
  });
  it("keeps the same image point under the cursor while zooming", () => {
    const pan = { x: -60, y: 40 }, anchor = { x: 120, y: -80 };
    const next = zoomAt(pan, anchor, 0.25, 0.8);
    expect((anchor.x - next.x) / 0.8).toBeCloseTo((anchor.x - pan.x) / 0.25);
    expect((anchor.y - next.y) / 0.8).toBeCloseTo((anchor.y - pan.y) / 0.25);
  });
  it("gives a little past the edge, less and less, and nothing inside it", () => {
    const image = { width: 2000, height: 1500 }, viewport = { width: 800, height: 600 };
    const at = (x: number) => stretchPan({ x, y: 0 }, image, viewport, 1).x;
    expect(at(500)).toBe(500);
    expect(at(700)).toBeGreaterThan(600);
    expect(at(700)).toBeLessThan(700);
    expect(at(800) - at(700)).toBeLessThan(at(700) - at(600));
    expect(at(1e6)).toBeLessThan(600 + viewport.width);
  });
  it("clamps the enlarged axis and centres the smaller axis", () => {
    expect(clampPan({ x: 10000, y: -10000 }, { width: 2000, height: 100 }, { width: 800, height: 600 }, 1)).toEqual({ x: 600, y: 0 });
  });
  it("rotates the fitting bounds without changing the original dimensions", () => {
    const size = { width: 4000, height: 3000 };
    expect(rotatedSize(size, 1)).toEqual({ width: 3000, height: 4000 });
    expect(rotatedSize(size, 2)).toEqual(size);
  });
  it("the navigator reaches both edges and describes the visible fraction", () => {
    const image = { width: 2000, height: 1000 }, box = { width: 500, height: 500 };
    expect(visibleArea(image, box, 1, { x: 750, y: 250 })).toEqual({ x: 0, y: 0, width: 0.25, height: 0.5 });
    expect(visibleArea(image, box, 1, { x: -750, y: -250 })).toEqual({ x: 0.75, y: 0.5, width: 0.25, height: 0.5 });
  });
});
