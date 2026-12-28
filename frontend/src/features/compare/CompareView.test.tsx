/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../shared/useMetadata", () => ({ useMetadata: () => ({ meta: {}, fields: [] }) }));
import { useLibrary } from "../../store/library";
import { useUi } from "../../store/ui";
import type { MediaItem } from "../../types/media";
import CompareView from "./CompareView";

const file = (id: string, kind: MediaItem["kind"] = "image"): MediaItem =>
  ({ id, path: id, fileName: id, size: 1, modified: null, kind, rating: 0, turns: 0, imported: false });
const press = (key: string) => fireEvent.keyDown(document, { key });
const pair = () => useUi.getState().pair?.join("");

beforeEach(() => {
  useLibrary.setState({ items: [file("a"), file("b"), file("v", "video"), file("c"), file("d")] });
  useUi.setState({ view: "compare", pair: ["a", "b"] });
  render(<CompareView />);
});

afterEach(cleanup);

it("goes through the others on the right, past the videos", () => {
  press("ArrowRight");
  expect(pair()).toBe("ac");
  press("ArrowLeft");
  press("ArrowLeft");
  expect(pair()).toBe("ad");
});

it("keeps the better one on the left and goes on with the next", () => {
  press("ArrowUp");
  expect(pair()).toBe("bc");
  fireEvent.click(screen.getByText("KEEP RIGHT"));
  expect(pair()).toBe("cd");
});
