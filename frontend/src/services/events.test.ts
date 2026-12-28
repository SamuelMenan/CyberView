import { beforeEach, describe, expect, it, vi } from "vitest";

const listen = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/event", () => ({ listen }));
import { subscribe, subscribeToJob } from "./events";

const heard = new Map<string, (event: { payload: unknown }) => void>();
const emit = (name: string, payload: unknown) => heard.get(name)?.({ payload });

beforeEach(() => {
  heard.clear();
  listen.mockReset();
  listen.mockImplementation(async (name: string, handler: (event: { payload: unknown }) => void) => {
    heard.set(name, handler);
    return () => heard.delete(name);
  });
});

describe("event subscriptions", () => {
  it("releases the listeners that worked if another one fails", async () => {
    const release = vi.fn();
    listen.mockResolvedValueOnce(release).mockRejectedValueOnce("raw IPC failure");
    await expect(subscribe({ "drives:changed": vi.fn(), "import:file": vi.fn() }))
      .rejects.toMatchObject({ code: "unexpected" });
    expect(release).toHaveBeenCalledOnce();
  });

  it("keeps what arrives before the job is known, in order, and drops the rest", async () => {
    const seen: number[] = [];
    const job = await subscribeToJob("jobId", { "playable:progress": ({ fraction }) => seen.push(fraction) });
    emit("playable:progress", { jobId: "a", fraction: 0.1 });
    emit("playable:progress", { jobId: "b", fraction: 0.5 });
    emit("playable:progress", { jobId: "a", fraction: 0.2 });
    expect(seen).toEqual([]);
    job.attach("a");
    emit("playable:progress", { jobId: "b", fraction: 0.9 });
    emit("playable:progress", { jobId: "a", fraction: 0.3 });
    expect(seen).toEqual([0.1, 0.2, 0.3]);
    job.unlisten();
    expect(heard.size).toBe(0);
  });
});
