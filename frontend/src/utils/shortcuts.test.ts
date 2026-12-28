import { expect, it } from "vitest";
import { commandFor, SHORTCUTS } from "./shortcuts";

const press = (key: string, mods: Partial<KeyboardEvent> = {}) =>
  commandFor({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });

it("understands the keys it announces", () => {
  expect(press("o", { ctrlKey: true })).toBe("open");
  expect(press("S", { ctrlKey: true, shiftKey: true })).toBe("slow");
  expect(press("F1")).toBe("shortcuts");
  expect(press(".")).toBe("frameForward");
  expect(press("3", { ctrlKey: true })).toBe("rate3");
});

it("leaves alone what is not its business", () => {
  expect(press("o")).toBeUndefined();
  expect(press("3")).toBeUndefined();
  expect(press("o", { ctrlKey: true, altKey: true })).toBeUndefined();
});

it("does not give the same keys to two commands", () => {
  const keys = Object.values(SHORTCUTS);
  expect(new Set(keys).size).toBe(keys.length);
});
