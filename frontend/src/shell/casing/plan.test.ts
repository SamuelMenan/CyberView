import { describe, expect, it } from "vitest";
import { planCasing, type CasingRequest, type Rect, type SlotName } from "./plan";

const MIN: CasingRequest = { mode: "min", width: 734, height: 442, unit: 1, readout: true, side: true };
const FULL: CasingRequest = { mode: "full", width: 960, height: 516, unit: 1, readout: true, side: true };
const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

/* Las posiciones de antes de que existiera el plano, medidas en la página. */
describe("casing plan", () => {
  it("keeps every slot of the small window where it was", () => {
    expect(planCasing(MIN)).toEqual({
      slots: {
        windowButtons: box(656, 6, 68, 20),
        orb: box(32, 12, 18, 18),
        tiles: box(4, 46, 22, 130),
        rail: box(37, 32, 73, 322),
        stage: box(115, 32, 386, 322),
        side: box(507, 34, 216, 320),
        status: box(115, 361, 611, 31),
        transport: box(111, 390, 615, 39),
        brand: box(49.5, 406, 48, 32),
      },
      railInset: 11.5,
      transportRow: 22,
      transportDrop: 8.5,
    });
  });

  it("keeps every slot of the full window where it was", () => {
    expect(planCasing(FULL)).toEqual({
      slots: {
        title: box(0, 0, 960, 26),
        windowButtons: box(886, 3, 68, 20),
        menu: box(0, 26, 960, 20),
        orb: box(6, 50, 18, 18),
        toolbar: box(32, 48, 920, 20),
        rail: box(11, 72, 93, 356),
        stage: box(109, 72, 618, 356),
        side: box(733, 74, 216, 354),
        status: box(109, 433, 843, 31),
        transport: box(0, 464, 960, 44),
      },
      railInset: 0,
      transportRow: 44,
      transportDrop: 0,
    });
  });

  it("gives the stage the room of whatever is closed", () => {
    const { slots } = planCasing({ ...MIN, readout: false, side: false });
    expect(slots.stage).toEqual(box(115, 32, 611, 353));
    expect(slots.side).toBeUndefined();
    expect(slots.status).toBeUndefined();
  });

  /* Las dos únicas parejas que se tocan, y a propósito: los botones van
   * dentro de la franja de título, y el estado se mete 2 bajo la barra. */
  const TOUCH: [SlotName, SlotName][] = [["title", "windowButtons"], ["status", "transport"]];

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
