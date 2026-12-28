/* @vitest-environment jsdom */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Drive } from "../../types/media";
import { useDrives } from "../../store/drives";

const api = vi.hoisted(() => ({ list: vi.fn(), detect: vi.fn(), subscribe: vi.fn() }));
vi.mock("../../services/drives", () => ({
  listDrives: api.list,
  detectCamera: api.detect,
  subscribeToDrives: api.subscribe,
  cameraCards: (drives: Drive[]) => drives.filter((drive) => drive.removable && drive.hasDcim),
}));
import { useDriveWatch } from "./useDriveWatch";

const card: Drive = { mount: "E:\\", label: null, total: 100, available: 50, removable: true, hasDcim: true };
let changed: (drives: Drive[]) => void;
beforeEach(() => {
  vi.resetAllMocks();
  useDrives.setState({ drives: [], cameraModels: {}, known: false });
  api.list.mockResolvedValue([card]);
  api.subscribe.mockImplementation((callback) => { changed = callback; return Promise.resolve(vi.fn()); });
});
afterEach(cleanup);

describe("camera identity on card insertion", () => {
  it("detects a mounted card without a library scan, and ignores capacity-only updates", async () => {
    api.detect.mockResolvedValue("SONY DSC-P100");
    renderHook(useDriveWatch);
    await waitFor(() => expect(useDrives.getState().cameraModels[card.mount]).toBe("SONY DSC-P100"));
    act(() => changed([{ ...card, available: 40 }]));
    expect(api.detect).toHaveBeenCalledTimes(1);
    act(() => changed([]));
    expect(useDrives.getState().cameraModels).toEqual({});
  });

  it("ignores a previous card's delayed result after removal and reinsertion", async () => {
    let finishOld!: (model: string) => void;
    api.detect.mockImplementationOnce(() => new Promise<string>((resolve) => { finishOld = resolve; }))
      .mockResolvedValueOnce("Canon PowerShot");
    renderHook(useDriveWatch);
    await waitFor(() => expect(api.detect).toHaveBeenCalledTimes(1));
    act(() => { changed([]); changed([card]); });
    await waitFor(() => expect(useDrives.getState().cameraModels[card.mount]).toBe("Canon PowerShot"));
    await act(async () => finishOld("SONY DSC-P100"));
    expect(useDrives.getState().cameraModels[card.mount]).toBe("Canon PowerShot");
  });
});
