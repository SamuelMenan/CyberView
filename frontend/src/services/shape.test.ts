import { describe, expect, it } from "vitest";
import { flattenPath } from "./shape";

describe("flattenPath", () => {
  it("samples path with 1px step resolution", () => {
    const mockPath = {
      getTotalLength: () => 100,
      getPointAtLength: (len: number) => ({ x: len, y: len * 2 }),
    } as unknown as SVGPathElement;

    const points = flattenPath(mockPath, 1, 0);
    // Con total=100 y STEP_PX=1, Math.ceil(100/1) = 100 puntos
    expect(points.length).toBe(100);
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points[99].x).toBeCloseTo(99, 1);
  });

  it("scales points by devicePixelRatio", () => {
    const mockPath = {
      getTotalLength: () => 10,
      getPointAtLength: (len: number) => ({ x: len, y: len }),
    } as unknown as SVGPathElement;

    const points = flattenPath(mockPath, 1.5, 0);
    expect(points.length).toBe(10);
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points[5]).toEqual({ x: 5 * 1.5, y: 5 * 1.5 });
  });

  it("handles zero or non-finite path lengths safely", () => {
    const emptyPath = {
      getTotalLength: () => 0,
      getPointAtLength: () => ({ x: 0, y: 0 }),
    } as unknown as SVGPathElement;

    expect(flattenPath(emptyPath, 1, 0)).toEqual([]);

    const nanPath = {
      getTotalLength: () => Number.NaN,
      getPointAtLength: () => ({ x: 0, y: 0 }),
    } as unknown as SVGPathElement;

    expect(flattenPath(nanPath, 1, 0)).toEqual([]);
  });
});
