import { describe, expect, it, vi } from "vitest";
import { listenAll } from "./events";
describe("event subscriptions",()=>{
  it("releases successful listeners if another subscription fails",async()=>{
    const first=vi.fn(),last=vi.fn();
    await expect(listenAll([Promise.resolve(first),Promise.reject("raw IPC failure"),Promise.resolve(last)]))
      .rejects.toMatchObject({code:"unexpected"});
    expect(first).toHaveBeenCalledOnce();expect(last).toHaveBeenCalledOnce();
  });
});
