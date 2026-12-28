/* @vitest-environment jsdom */
import { beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, readSettings } from "../services/settings";
import { useSettings } from "./settings";
import { useWindow } from "./window";

beforeEach(() => {
  localStorage.clear();
  useSettings.setState(DEFAULT_SETTINGS);
});

it("remembers every setting without forgetting the others", () => {
  useSettings.getState().setThumbStep(256);
  useSettings.getState().setDestination("D:\\Photos");
  useSettings.getState().setTheme("dark");
  expect(readSettings()).toEqual({ theme: "dark", thumbStep: 256, destination: "D:\\Photos", largeText: false, sounds: true });
  expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
});

it("tells the window about large text", () => {
  const setLargeText = vi.fn();
  useWindow.setState({ setLargeText });
  useSettings.getState().setLargeText(true);
  expect(setLargeText).toHaveBeenCalledWith(true);
  expect(readSettings().largeText).toBe(true);
});

it("falls back to the defaults field by field when what is stored is damaged", () => {
  localStorage.setItem("cv.settings", JSON.stringify({ theme: "pink", thumbStep: 999, destination: "D:\\Photos" }));
  expect(readSettings()).toEqual({ ...DEFAULT_SETTINGS, destination: "D:\\Photos" });
  localStorage.setItem("cv.settings", "{");
  expect(readSettings()).toEqual(DEFAULT_SETTINGS);
});
