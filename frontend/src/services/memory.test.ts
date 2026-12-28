/* @vitest-environment jsdom */
import { beforeEach, expect, it } from "vitest";
import { noteRecent, notePlace, placeOf, readRecent } from "./memory";

beforeEach(() => localStorage.clear());

it("keeps the last folders, newest first and without repeats", () => {
  for (const name of "abcdefg") noteRecent(`D:\\${name}`);
  noteRecent("d:\\C");
  expect(readRecent()).toEqual(["d:\\C", "D:\\g", "D:\\f", "D:\\e", "D:\\d", "D:\\b"]);
});

it("remembers a video left half way, and forgets one that ended", () => {
  notePlace("v", 42.7, 120);
  expect(placeOf("v")).toBe(42);
  notePlace("v", 118, 120);
  expect(placeOf("v")).toBeNull();
  notePlace("w", 2, 120);
  expect(placeOf("w")).toBeNull();
});

it("damaged memory is no memory", () => {
  localStorage.setItem("cv.recent", "{");
  localStorage.setItem("cv.places", "[1]");
  expect(readRecent()).toEqual([]);
  expect(placeOf("v")).toBeNull();
});
