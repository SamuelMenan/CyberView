import { expect, it } from "vitest";
import { rowAt, rowsOf, sectionsOf, verticalFrom } from "./gridRows";

const days = sectionsOf(["a", "a", "a", "a", "b", "c", "c"], (day) => day);

it("starts a new row, with its title, on every day", () => {
  expect(days).toEqual([
    { title: "a", start: 0, count: 4 }, { title: "b", start: 4, count: 1 }, { title: "c", start: 5, count: 2 },
  ]);
  expect(rowsOf(7, 3, days).map((row) => (row.kind === "title" ? row.section.title : [row.start, row.end])))
    .toEqual(["a", [0, 3], [3, 4], "b", [4, 5], "c", [5, 7]]);
  expect(rowsOf(7, 3, null)).toHaveLength(3);
});

it("goes up and down through titles and short rows", () => {
  const rows = rowsOf(7, 3, days);
  expect(rowAt(rows, 5)).toBe(6);
  expect(verticalFrom(rows, 2, 1)).toBe(3);
  expect(verticalFrom(rows, 3, 1)).toBe(4);
  expect(verticalFrom(rows, 6, -1)).toBe(4);
  expect(verticalFrom(rows, 0, -1)).toBe(0);
  expect(verticalFrom(rows, 6, 1)).toBe(6);
});
