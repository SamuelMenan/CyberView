import { describe, expect, it } from "vitest";
import { planCasing, type CasingRequest, type Rect, type SlotName } from "./plan";

const MIN: CasingRequest = { mode: "min", width: 734, height: 442, unit: 1, readout: true, side: true };
const FULL: CasingRequest = { mode: "full", width: 960, height: 516, unit: 1, readout: true, side: true };
const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

/* Las posiciones, una a una. El aire entre ellas lo fija `spacing.test.ts`. */
describe("casing plan", () => {
  it("keeps every slot of the small window where it was", () => {
    expect(planCasing(MIN)).toEqual({
      slots: {
        windowButtons: box(659, 7, 68, 20),
        orb: box(31, 19, 14, 14),
        tiles: box(4, 42, 22, 130),
        rail: box(33, 38, 73, 311),
        stage: box(113, 38, 391, 311),
        side: box(511, 38, 216, 311),
        status: box(113, 356, 614, 31),
        transport: box(113, 394, 614, 39),
        search: box(556, 8, 96, 18),
        brand: box(48.5, 367, 46, 34),
      },
      railInset: 1.5,
      transportRow: 22,
      transportDrop: 8.5,
      playDrop: 14,
      seekRow: 12,
    });
  });

  it("keeps every slot of the full window where it was", () => {
    expect(planCasing(FULL)).toEqual({
      slots: {
        title: box(0, 0, 960, 26),
        windowButtons: box(885, 3, 68, 20),
        menu: box(0, 26, 960, 20),
        orb: box(10, 63, 14, 14),
        toolbar: box(32, 60, 676, 20),
        search: box(754, 55, 196, 20),
        rail: box(10, 84, 93, 324),
        stage: box(113, 87, 616, 321),
        side: box(731, 87, 216, 321),
        status: box(113, 410, 834, 29),
        transport: box(110, 449, 840, 57),
        brand: box(21, 441, 64, 46),
      },
      screen: { ...box(110, 84, 840, 358), radius: 14 },
      railInset: 0,
      transportRow: 45,
      transportDrop: 13.5,
      playDrop: 13.5,
      seekRow: 21,
    });
  });

  it("squares the black frame when the stage reaches its right side", () => {
    expect(planCasing({ ...FULL, side: false }).screen!.radius).toBe(0);
  });

  it("gives the stage the room of whatever is closed", () => {
    const { slots } = planCasing({ ...MIN, readout: false, side: false });
    expect(slots.stage).toEqual(box(113, 38, 614, 349));
    expect(slots.side).toBeUndefined();
    expect(slots.status).toBeUndefined();
  });

  it.each([[MIN, 349], [FULL, 352]])("gives the stage and the panel the same foot", (base, height) => {
    const { slots } = planCasing({ ...base, readout: false });
    expect(slots.stage!.height).toBe(height);
    expect(slots.side!.height).toBe(height);
  });

  /* La única pareja que se toca, y a propósito: los botones van dentro de
   * la franja de título. */
  const TOUCH: [SlotName, SlotName][] = [["title", "windowButtons"]];

  it.each([MIN, FULL].flatMap((base) => [1, 1.75, 2, 2.75, 3.5].flatMap((unit) => [true, false].flatMap((readout) =>
    [true, false].map((side) => ({ ...base, unit, width: Math.round(base.width * unit), height: Math.round(base.height * unit), readout, side }))))))(
    "never overlaps two slots: $mode ×$unit readout $readout side $side", (request) => {
      const slots = Object.entries(planCasing(request).slots) as [SlotName, Rect][];
      for (const [name, a] of slots) {
        expect(a.width * a.height, name).toBeGreaterThan(0);
        expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= request.width && a.y + a.height <= request.height, name).toBe(true);
        for (const [other, b] of slots) {
          if (name >= other || TOUCH.some((pair) => pair.includes(name) && pair.includes(other))) continue;
          const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
          expect(apart, `${name} / ${other}`).toBe(true);
        }
      }
    });
});
