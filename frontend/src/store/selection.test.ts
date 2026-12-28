import { beforeEach, expect, it } from "vitest";
import { useSelection } from "./selection";

const now = () => useSelection.getState();
const chosen = () => [...now().chosen].sort().join("");
beforeEach(() => now().select("a"));

it("adds and removes one at a time, and one alone is not a group", () => {
  now().toggle("b");
  expect([chosen(), now().selectedId]).toEqual(["ab", "b"]);
  now().toggle("c");
  now().toggle("c");
  expect([chosen(), now().selectedId]).toEqual(["ab", "b"]);
  now().toggle("a");
  expect([chosen(), now().selectedId]).toEqual(["", "b"]);
});

it("keeps the start while it stretches", () => {
  now().extend(["a", "b", "c"], "c");
  expect([chosen(), now().anchorId, now().selectedId]).toEqual(["abc", "a", "c"]);
  now().extend(["a", "b"], "b");
  expect(chosen()).toBe("ab");
});

it("choosing one alone forgets the rest", () => {
  now().choose(["a", "b", "c"]);
  expect(now().selectedId).toBe("a");
  now().select("b");
  expect(chosen()).toBe("");
});
