import { beforeEach, expect, it, vi } from "vitest";
import type { ImportHandlers } from "../services/import";

const api = vi.hoisted(() => ({ executeImport: vi.fn(), cancelImport: vi.fn(), subscribeToImport: vi.fn() }));
vi.mock("../services/import", () => api);

let handlers: ImportHandlers;
const release = vi.fn();
const settle = () => new Promise((done) => setTimeout(done));
const summary = { copied: 2, skipped: 0, failed: 0, bytes: 30, cancelled: false };

/** Un módulo nuevo por test: recuerda qué copia hay en marcha. */
async function store() {
  vi.resetModules();
  return (await import("./importRun")).useImportRun;
}

beforeEach(() => {
  vi.resetAllMocks();
  api.executeImport.mockResolvedValue("plan");
  api.cancelImport.mockResolvedValue(true);
  api.subscribeToImport.mockImplementation(async (_: string, given: ImportHandlers) => { handlers = given; return release; });
});

it("listens before copying, follows the progress and lets go at the end", async () => {
  const run = await store();
  run.getState().start("plan", {});
  await settle();
  expect(api.subscribeToImport.mock.invocationCallOrder[0]).toBeLessThan(api.executeImport.mock.invocationCallOrder[0]);
  handlers.onProgress?.({ planId: "plan", done: 1, total: 2, bytes: 10, allBytes: 40 });
  handlers.onError?.({ planId: "plan", entryId: "e", fileName: "A.JPG", code: "unreadable" });
  expect(run.getState()).toMatchObject({ status: "running", done: 1, total: 2, fraction: 0.25, left: null, failures: ["A.JPG"] });
  handlers.onFinished?.({ planId: "plan", summary });
  expect(run.getState()).toMatchObject({ status: "done", summary });
  expect(release).toHaveBeenCalledOnce();
});

it("never runs two copies at once nor forgets the one running", async () => {
  const run = await store();
  run.getState().start("plan", {});
  run.getState().start("other", {});
  run.getState().reset();
  await settle();
  expect(api.executeImport).toHaveBeenCalledTimes(1);
  expect(run.getState().status).toBe("running");
  run.getState().cancel();
  expect(api.cancelImport).toHaveBeenCalledWith("plan");
});

it("can start again after a copy that could not begin", async () => {
  const run = await store();
  const error = { code: "destination-is-source", message: "no" };
  api.executeImport.mockRejectedValueOnce(error);
  run.getState().start("plan", {});
  await settle();
  expect(run.getState()).toMatchObject({ status: "idle", error });
  run.getState().start("plan", {});
  expect(run.getState()).toMatchObject({ status: "running", error: null });
});

it("says how long is left once the pace is known", async () => {
  const { secondsLeft } = await import("./importRun");
  expect(secondsLeft(100, 400, 10_000)).toBe(30);
  expect(secondsLeft(100, 400, 500)).toBeNull();
  expect(secondsLeft(0, 400, 10_000)).toBeNull();
  expect(secondsLeft(400, 400, 10_000)).toBeNull();
});
