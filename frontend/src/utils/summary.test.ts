import { expect, it } from "vitest";
import type { MediaItem } from "../types/media";
import type { ItemDetails } from "../types/metadata";
import { summarise } from "./summary";

const item = (id: string, patch: Partial<MediaItem>): MediaItem =>
  ({ id, path: id, fileName: `${id}.JPG`, size: 10, modified: null, kind: "image", rating: 0, turns: 0, imported: false, ...patch });
const known = (id: string, patch: Partial<ItemDetails>): [string, ItemDetails] =>
  [id, { id, takenAt: null, width: null, height: null, camera: null, duration: null, ...patch }];

it("counts what is on the card", () => {
  const morning = new Date(2012, 8, 14, 9).getTime(), night = new Date(2012, 8, 14, 23).getTime(), next = new Date(2012, 8, 15).getTime();
  const all = summarise([
    item("a", { modified: next, rating: 3 }), item("b", { modified: night, imported: true }),
    item("c", { modified: morning, kind: "video", fileName: "C.mp4", size: 100 }), item("d", {}),
  ], new Map([known("a", { camera: "SONY DSC-H70" }), known("c", { duration: 12.5 })]), ({ modified }) => modified);
  expect(all).toMatchObject({ photos: 3, videos: 1, bytes: 130, playing: 12.5, first: morning, latest: next, rated: 1, imported: 1 });
  expect(all.days.map(({ count }) => count)).toEqual([2, 1]);
  expect(all.types).toEqual([{ name: "JPG", count: 3, bytes: 30 }, { name: "MP4", count: 1, bytes: 100 }]);
  expect(all.cameras[0]).toMatchObject({ name: "", count: 3 });
});

it("an empty card is not an error", () => {
  expect(summarise([], new Map(), () => null)).toMatchObject({ photos: 0, first: null, days: [], types: [] });
});
