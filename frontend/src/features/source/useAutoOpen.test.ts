/* @vitest-environment jsdom */
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useDrives } from "../../store/drives";
import { useSettings } from "../../store/settings";
import { useUi } from "../../store/ui";
import type { Drive } from "../../types/media";
import { useAutoOpen } from "./useAutoOpen";

const card: Drive = { mount: "E:\\", label: null, total: 4e9, available: 1e9, removable: true, hasDcim: true };
const open = vi.fn();
const plug = (...drives: Drive[]) => useDrives.getState().setDrives(drives);

beforeEach(() => {
  open.mockClear();
  plug();
  useUi.setState({ view: "home" });
  useSettings.setState({ openCards: true });
  renderHook(() => useAutoOpen(open));
});
afterEach(cleanup);

it("opens a card once, when it appears", () => {
  plug(card);
  plug(card, { ...card, mount: "F:\\", hasDcim: false });
  expect(open).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledWith("E:\\");
});

it("does not interrupt a photo being looked at", () => {
  useUi.setState({ view: "viewer" });
  plug(card);
  expect(open).not.toHaveBeenCalled();
});

it("does nothing unless it was asked for", () => {
  useSettings.setState({ openCards: false });
  plug(card);
  expect(open).not.toHaveBeenCalled();
});
