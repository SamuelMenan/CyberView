import { expect, it } from "vitest";
import { lands } from "./windowPlace";

const size = { width: 700, height: 400 };
const main = { x: 0, y: 0, width: 1920, height: 1080 };
const left = { x: -1920, y: 0, width: 1920, height: 1080 };

it("goes back only where some screen still is", () => {
  expect(lands({ x: 300, y: 200 }, size, [main])).toBe(true);
  expect(lands({ x: -1500, y: 200 }, size, [main, left])).toBe(true);
  expect(lands({ x: -1500, y: 200 }, size, [main])).toBe(false);
  expect(lands({ x: 1700, y: 200 }, size, [main])).toBe(false);
  expect(lands({ x: 300, y: -20 }, size, [main])).toBe(false);
  expect(lands({ x: 300, y: 200 }, size, [])).toBe(false);
});
