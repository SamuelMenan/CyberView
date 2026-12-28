/* @vitest-environment jsdom */
import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSelection } from "../../store/selection";
import type { MediaItem } from "../../types/media";
import { useGalleryKeys } from "./useGalleryKeys";

const items = Array.from({ length: 10 }, (_, index) => ({ id: `p${index}` }) as MediaItem);
const reveal = vi.fn();
const open = vi.fn();
const press = (key: string, target: Element | Document = document) => fireEvent.keyDown(target, { key });
const chosen = () => useSelection.getState().selectedId;

beforeEach(() => {
  vi.clearAllMocks();
  useSelection.setState({ selectedId: "p4" });
  renderHook(() => useGalleryKeys({ items, columns: 3, reveal, open }));
});
afterEach(() => { cleanup(); document.body.replaceChildren(); });

it("moves the selection through the grid and stops at the edges", () => {
  press("ArrowRight");
  expect(chosen()).toBe("p5");
  press("ArrowUp");
  expect(chosen()).toBe("p2");
  press("ArrowUp");
  expect(chosen()).toBe("p2");
  press("End");
  expect(chosen()).toBe("p9");
  expect(reveal).toHaveBeenLastCalledWith(9);
});

it("starts at the first one when nothing is selected", () => {
  useSelection.setState({ selectedId: null });
  press("ArrowDown");
  expect(chosen()).toBe("p0");
});

it("opens the selected one with Space, unless a control has the focus", () => {
  const button = document.body.appendChild(document.createElement("button"));
  press(" ", button);
  expect(open).not.toHaveBeenCalled();
  press(" ");
  expect(open).toHaveBeenCalledWith("p4");
});

it("leaves the arrows to whoever is typing", () => {
  press("ArrowRight", document.body.appendChild(document.createElement("input")));
  expect(chosen()).toBe("p4");
});
