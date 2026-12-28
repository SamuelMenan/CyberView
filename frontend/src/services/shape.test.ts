/* @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { flattenPath, warmPath } from "./shape";

describe("flattenPath", () => {
  it("samples path with 1px step resolution", () => {
    const mockPath = {
      getAttribute: () => "trazo 1",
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
      getAttribute: () => "trazo 2",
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
      getAttribute: () => "trazo 3",
      getTotalLength: () => 0,
      getPointAtLength: () => ({ x: 0, y: 0 }),
    } as unknown as SVGPathElement;

    expect(flattenPath(emptyPath, 1, 0)).toEqual([]);

    const nanPath = {
      getAttribute: () => "trazo 4",
      getTotalLength: () => Number.NaN,
      getPointAtLength: () => ({ x: 0, y: 0 }),
    } as unknown as SVGPathElement;

    expect(flattenPath(nanPath, 1, 0)).toEqual([]);
  });

  /* Medio segundo por contorno, con la ventana parada: solo la primera vez. */
  it("remembers an outline it has already flattened", () => {
    let calls = 0;
    const path = (d: string) => ({
      getAttribute: () => d,
      getTotalLength: () => 10,
      getPointAtLength: (len: number) => { calls += 1; return { x: len, y: 0 }; },
    } as unknown as SVGPathElement);

    const first = flattenPath(path("uno"), 1);
    expect(flattenPath(path("uno"), 1)).toEqual(first);
    expect(calls).toBe(10);
    flattenPath(path("uno"), 1.25);
    flattenPath(path("otro"), 1);
    expect(calls).toBe(30);
  });

  it("finds the outline ready when it was prepared ahead", async () => {
    const calls = vi.fn((len: number) => ({ x: len, y: 0 }));
    const element = document.createElementNS("http://www.w3.org/2000/svg", "path") as SVGPathElement;
    Object.assign(element, { getTotalLength: () => 10, getPointAtLength: calls });
    const create = vi.spyOn(document, "createElementNS").mockReturnValue(element);
    warmPath("preparado", 1);
    create.mockRestore();
    await vi.waitFor(() => expect(calls).toHaveBeenCalledTimes(10));
    expect(flattenPath(element, 1)).toHaveLength(10);
    expect(calls).toHaveBeenCalledTimes(10);
  });
});
