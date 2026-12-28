import { beforeEach, expect, it } from "vitest";
import type { Drive } from "../types/media";
import { useDrives } from "./drives";

const card = (mount: string): Drive => ({ mount, label: null, total: 1, available: 1, removable: true, hasDcim: true });
const drives = () => useDrives.getState();
beforeEach(() => useDrives.setState({ drives: [], cameraModels: {}, known: false }));

it("tells «nothing plugged in» from «not looked yet»", () => {
  expect(drives().known).toBe(false);
  drives().setDrives([]);
  expect(drives().known).toBe(true);
});

it("forgets the camera of a card that was taken out", () => {
  drives().setDrives([card("E:\\"), card("F:\\")]);
  drives().setCameraModel("E:\\", "DSC-W1");
  drives().setCameraModel("F:\\", "DSC-T7");
  drives().setDrives([card("F:\\")]);
  expect(drives().cameraModels).toEqual({ "F:\\": "DSC-T7" });
});

it("ignores a late answer about a card that is no longer there", () => {
  drives().setCameraModel("E:\\", "DSC-W1");
  expect(drives().cameraModels).toEqual({});
});
