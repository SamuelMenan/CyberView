import { expect, it } from "vitest";
import type { MediaItem } from "../../types/media";
import { afterVideo, type Mode } from "./useContinuation";

const reel = ["v1", "p1", "v2", "v3"].map((id) => ({ id, kind: id[0] === "v" ? "video" : "image" }) as MediaItem);
const after = (index: number, mode: Partial<Mode>, seen: string[] = [], random = 0) => {
  const next = afterVideo(reel, index, { continuous: false, shuffle: false, repeat: false, ...mode }, new Set(seen), () => random);
  return typeof next === "string" || next === null ? next : next.id;
};

it("stops, unless it was told to go on", () => {
  expect(after(0, {})).toBeNull();
  expect(after(0, { repeat: true })).toBe("again");
});

it("goes to the next video, over the photos, and ends at the last one", () => {
  expect(after(0, { continuous: true })).toBe("v2");
  expect(after(3, { continuous: true })).toBeNull();
  expect(after(3, { continuous: true, repeat: true })).toBe("v1");
});

it("does not repeat one until all have played", () => {
  expect(after(0, { continuous: true, shuffle: true }, ["v1", "v2"])).toBe("v3");
  expect(after(3, { continuous: true, shuffle: true }, ["v1", "v2", "v3"])).toBeNull();
  expect(after(3, { continuous: true, shuffle: true, repeat: true }, ["v1", "v2", "v3"], 0.9)).toBe("v2");
});
