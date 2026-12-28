import { expect, it } from "vitest";
import { filterOf, isNeutral, NEUTRAL } from "./picture";

it("does not filter at all when nothing was touched", () => {
  expect(isNeutral(NEUTRAL)).toBe(true);
  expect(filterOf(NEUTRAL)).toBeUndefined();
});

it("only asks for what was moved", () => {
  expect(filterOf({ ...NEUTRAL, saturation: -1 })).toBe("saturate(0.00)");
  expect(filterOf({ ...NEUTRAL, brightness: 1, hue: 0.5 })).toBe("brightness(1.60) hue-rotate(90deg)");
});
