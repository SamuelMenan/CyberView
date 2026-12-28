import { describe, expect, it } from "vitest";
import type { MediaItem } from "../../types/media";
import { preloadOrder } from "./usePreloadNext";

const reel = (count: number) => Array.from({ length: count }, (_, n) =>
  ({ path: `p${n}`, kind: n === 2 ? "video" : "image", size: 5 }) as MediaItem);
const names = (urls: string[]) => urls.map((url) => `${url.includes("/copy/") ? "copy" : "whole"} ${/p\d+/.exec(url)?.[0]}`);

describe("what gets ready before it is asked for", () => {
  it("copies first, towards where you are going, and one whole photo", () => {
    expect(names(preloadOrder(reel(9), 3, 1))).toEqual(["copy p4", "copy p5", "copy p6", "whole p4"]);
    expect(names(preloadOrder(reel(9), 6, -1))).toEqual(["copy p5", "copy p4", "copy p3", "copy p7", "whole p5"]);
  });
  it("wraps around and never repeats", () => {
    expect(names(preloadOrder(reel(2), 0, 1))).toEqual(["copy p1", "whole p1"]);
    expect(preloadOrder(reel(1), 0, 1)).toEqual([]);
  });
});
