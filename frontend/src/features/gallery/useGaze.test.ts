import { describe, expect, it } from "vitest";
import type { MediaItem } from "../../types/media";
import { rowsOf } from "../../utils/gridRows";
import { gazeOrder } from "./useGaze";

const items = Array.from({ length: 12 }, (_, n) => ({ path: String(n) }) as MediaItem);

describe("what the gallery is looking at", () => {
  it("puts the visible rows first, then below, then above", () => {
    const rows = rowsOf(12, 2, null);
    expect(gazeOrder(items, rows, { startIndex: 2, endIndex: 3 }, { startIndex: 1, endIndex: 4 }))
      .toEqual({ visible: 4, paths: ["4", "5", "6", "7", "8", "9", "2", "3"] });
  });
  it("skips the day titles", () => {
    const rows = rowsOf(12, 6, [{ title: "a", start: 0, count: 3 }, { title: "b", start: 3, count: 9 }]);
    expect(gazeOrder(items, rows, { startIndex: 0, endIndex: 2 }, { startIndex: 0, endIndex: 2 }).paths).toEqual(["0", "1", "2"]);
  });
});
