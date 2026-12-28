/* @vitest-environment jsdom */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({ planImport: vi.fn(), cancelPlan: vi.fn(), verifyEntries: vi.fn(), defaultDestination: vi.fn(), chooseFolder: vi.fn() }));
vi.mock("../../services/import", () => api);
vi.mock("../../services/dialog", () => ({ chooseFolder: api.chooseFolder }));
import { useImportPlan } from "./useImportPlan";
import { useImportRun } from "../../store/importRun";
import { useSettings } from "../../store/settings";
import type { ImportPlan, Verification } from "../../types/import";
import type { MediaItem } from "../../types/media";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
const items: MediaItem[] = [{ id: "photo", path: "E:/photo.jpg", fileName: "photo.jpg", kind: "image", size: 20, modified: 1, rating: 0, turns: 0, imported: false }];
function plan(id: string): ImportPlan {
  return { id, destinationRoot: id, freeBytes: null, totals: { new: 0, conflicts: 1, duplicates: 0, skipped: 0, bytes: 20 },
    entries: [{id:"entry",source:"E:/photo.jpg",destination:id+"/photo.jpg",fileName:"photo.jpg",
      size:20,modified:1,status:"conflict",existing:{size:20,modified:2}}] };
}
beforeEach(() => {
  vi.clearAllMocks();
  api.defaultDestination.mockResolvedValue("A");
  api.cancelPlan.mockResolvedValue(true);
  useSettings.setState({ destination: null });
  api.planImport.mockResolvedValue(plan("A"));
  useImportRun.setState({status:"idle",start:vi.fn(),reset:vi.fn()});
});
afterEach(cleanup);

describe("import planning", () => {
  it("disables execution immediately while a different destination is planned", async () => {
    const next = deferred<ImportPlan>();
    const { result } = renderHook(() => useImportPlan(items));
    await waitFor(() => expect(result.current.canStart).toBe(true));
    api.chooseFolder.mockResolvedValue("B");
    api.planImport.mockReturnValueOnce(next.promise);
    await act(async () => { await result.current.changeDestination(); });
    expect(result.current.destination).toBe("B");
    expect(result.current.plan).toBeNull();
    expect(result.current.canStart).toBe(false);
    act(() => result.current.start());
    expect(useImportRun.getState().start).not.toHaveBeenCalled();
    await act(async () => { next.resolve(plan("B")); });
    act(() => result.current.start());
    expect(useImportRun.getState().start).toHaveBeenCalledWith("B", {}, expect.objectContaining({ verify: false }));
  });

  it("ignores a verification from the previous plan even when entry IDs repeat", async () => {
    const old = deferred<Verification[]>();
    api.verifyEntries.mockReturnValue(old.promise);
    const { result } = renderHook(() => useImportPlan(items));
    await waitFor(() => expect(result.current.canStart).toBe(true));
    act(() => { void result.current.verify("entry"); });
    expect(result.current.canStart).toBe(false);
    api.chooseFolder.mockResolvedValue("B");
    api.planImport.mockResolvedValue(plan("B"));
    await act(async () => { await result.current.changeDestination(); });
    await waitFor(() => expect(result.current.plan?.id).toBe("B"));
    act(() => result.current.resolve("entry","replace"));
    await act(async () => { old.resolve([{id:"entry",identical:true,sampled:false}]); });
    expect(result.current.verdicts).toEqual({});
    expect(result.current.resolutions).toEqual({entry:"replace"});
  });

  it("ignores an older plan that arrives after a newer one", async () => {
    const old = deferred<ImportPlan>();
    api.planImport.mockReturnValueOnce(old.promise);
    const { result } = renderHook(() => useImportPlan(items));
    await waitFor(() => expect(api.planImport).toHaveBeenCalledTimes(1));
    api.chooseFolder.mockResolvedValue("B");
    api.planImport.mockResolvedValue(plan("B"));
    await act(async () => { await result.current.changeDestination(); });
    await waitFor(() => expect(result.current.plan?.id).toBe("B"));
    await act(async () => { old.resolve(plan("A")); });
    expect(result.current.plan?.id).toBe("B");
  });

  it("replans when the same folder is chosen again and invalidates changed sources", async () => {
    const { result, rerender } = renderHook(({source}) => useImportPlan(source), {initialProps:{source:items}});
    await waitFor(() => expect(result.current.canStart).toBe(true));
    api.chooseFolder.mockResolvedValue("A");
    await act(async () => { await result.current.changeDestination(); });
    await waitFor(() => expect(api.planImport).toHaveBeenCalledTimes(2));
    rerender({source:[]});
    expect(result.current.plan).toBeNull();
    expect(result.current.canStart).toBe(false);
  });

  /* A3: se pedía siempre la carpeta por defecto. */
  it("imports to the folder chosen in Settings", async () => {
    useSettings.setState({ destination: "D:/Photos" });
    const { result } = renderHook(() => useImportPlan(items));
    await waitFor(() => expect(result.current.canStart).toBe(true));
    expect(result.current.destination).toBe("D:/Photos");
    expect(api.planImport.mock.calls.map(call => call[2])).toEqual(["D:/Photos"]);
    expect(api.defaultDestination).not.toHaveBeenCalled();
  });

  /* A5: salir a medias dejaba la tarjeta leyéndose hasta el final. */
  it("stops reading the card when nobody waits for the plan any more", async () => {
    api.planImport.mockReturnValue(new Promise(() => {}));
    const { unmount } = renderHook(() => useImportPlan(items));
    await waitFor(() => expect(api.planImport).toHaveBeenCalled());
    unmount();
    expect(api.cancelPlan).toHaveBeenCalledWith(api.planImport.mock.calls[0][0]);
  });

  /* M3: se descubría a mitad de la copia. */
  it("does not start a copy that will not fit, and reacts to each decision", async () => {
    api.planImport.mockResolvedValue({ ...plan("A"), freeBytes: 10 });
    const { result } = renderHook(() => useImportPlan(items));
    await waitFor(() => expect(result.current.canStart).toBe(true));
    act(() => result.current.resolve("entry", "keepBoth"));
    expect(result.current.missing).toEqual({ needed: 20, free: 10 });
    expect(result.current.canStart).toBe(false);
    act(() => result.current.resolve("entry", "replace"));
    expect(result.current.missing).toBeNull();
    expect(result.current.canStart).toBe(true);
  });
});
