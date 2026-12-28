import { beforeEach, describe, expect, it, vi } from "vitest";

import { rateFiles, turnFiles } from "../services/files";
import type { MediaItem } from "../types/media";
import { useLibrary } from "./library";
import { useSelection } from "./selection";
import { rate, targets, turn, undo, useHistory } from "./targets";

vi.mock("../services/files", () => ({ rateFiles: vi.fn(() => Promise.resolve()), turnFiles: vi.fn(() => Promise.resolve()) }));

const file = (id: string, rating = 0): MediaItem =>
  ({ id, path: id, fileName: id, size: 1, modified: null, kind: "image", rating, turns: 0, imported: false });
const stars = () => useLibrary.getState().items.map(({ rating }) => rating);
const turns = () => useLibrary.getState().items.map((item) => item.turns);

beforeEach(() => {
  vi.clearAllMocks();
  useLibrary.setState({ items: [file("a", 5), file("b", 2), file("c")] });
  useSelection.getState().choose(["a", "b"]);
  useHistory.setState({ changes: [] });
});

describe("undo", () => {
  it("gives every file back its own stars, on screen and on disk", () => {
    rate(targets(), 1);
    expect(stars()).toEqual([1, 1, 0]);
    expect(undo()).toBe(true);
    expect(stars()).toEqual([5, 2, 0]);
    expect(vi.mocked(rateFiles).mock.calls.slice(1)).toEqual([[["a"], 5], [["b"], 2]]);
    expect(undo()).toBe(false);
  });

  it("undoes in reverse order", () => {
    turn(targets(), 1);
    rate(targets(), 3);
    turn(targets(), 1);
    expect(turns()).toEqual([2, 2, 0]);
    undo();
    expect([turns(), stars()]).toEqual([[1, 1, 0], [3, 3, 0]]);
    undo();
    undo();
    expect([turns(), stars()]).toEqual([[0, 0, 0], [5, 2, 0]]);
    expect(turnFiles).toHaveBeenLastCalledWith(["a", "b"], 3);
  });

  it("forgets what could not be saved, and shows it as it was", async () => {
    vi.mocked(rateFiles).mockRejectedValueOnce(new Error("no"));
    rate(targets(), 4);
    await vi.waitFor(() => expect(stars()).toEqual([5, 2, 0]));
    expect(useHistory.getState().changes).toEqual([]);
  });
});
