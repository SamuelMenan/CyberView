/* @vitest-environment jsdom */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const api=vi.hoisted(()=>({clearWindowShape:vi.fn(),flattenPath:vi.fn(),setWindowShape:vi.fn(),clientOffset:vi.fn(),isWindowMaximized:vi.fn()}));
vi.mock("../../services/shape",()=>api);
vi.mock("../../services/window",()=>api);
import { useWindowRegion } from "./useWindowRegion";
const outline={current:{} as SVGPathElement};
const trace="M0 0H10V10Z";
beforeEach(()=>{
  vi.resetAllMocks();
  api.flattenPath.mockReturnValue([{x:10,y:20},{x:20,y:20},{x:10,y:30}]);
  api.clientOffset.mockResolvedValue({x:3,y:4});
  api.isWindowMaximized.mockResolvedValue(false);
  api.setWindowShape.mockResolvedValue(undefined);
  api.clearWindowShape.mockResolvedValue(undefined);
});
afterEach(cleanup);
describe("native shell region",()=>{
  it("uses the rendered path, DPR and physical client offset",async()=>{
    const {rerender}=renderHook(({active})=>useWindowRegion(outline,active?trace:"",1.5),{initialProps:{active:true}});
    await waitFor(()=>expect(api.setWindowShape).toHaveBeenCalledOnce());
    expect(api.flattenPath).toHaveBeenCalledWith(outline.current,1.5,0);
    expect(api.setWindowShape).toHaveBeenCalledWith([{x:13,y:24},{x:23,y:24},{x:13,y:34}]);
    rerender({active:true});
    expect(api.setWindowShape).toHaveBeenCalledOnce();
    rerender({active:false});
    await waitFor(()=>expect(api.clearWindowShape).toHaveBeenCalledOnce());
  });
  it("ignores a delayed offset after fullscreen is requested",async()=>{
    let resolve!: (value:{x:number;y:number})=>void;
    api.clientOffset.mockReturnValue(new Promise(done=>{resolve=done;}));
    const {rerender}=renderHook(({active})=>useWindowRegion(outline,active?trace:"",1),{initialProps:{active:true}});
    await waitFor(()=>expect(api.clientOffset).toHaveBeenCalledOnce());
    rerender({active:false});
    await act(async()=>{resolve({x:0,y:0});});
    await waitFor(()=>expect(api.clearWindowShape).toHaveBeenCalledOnce());
    expect(api.setWindowShape).not.toHaveBeenCalled();
  });
  it("does not cut a window on its way to full size",async()=>{
    api.isWindowMaximized.mockResolvedValue(true);
    renderHook(()=>useWindowRegion(outline,trace,1));
    await waitFor(()=>expect(api.isWindowMaximized).toHaveBeenCalledOnce());
    await act(async()=>{});
    expect(api.flattenPath).not.toHaveBeenCalled();
    expect(api.setWindowShape).not.toHaveBeenCalled();
  });
  it("clears after an already submitted shape finishes, not before it",async()=>{
    let finish!: ()=>void;
    api.setWindowShape.mockReturnValue(new Promise<void>(done=>{finish=done;}));
    const {rerender}=renderHook(({active})=>useWindowRegion(outline,active?trace:"",1),{initialProps:{active:true}});
    await waitFor(()=>expect(api.setWindowShape).toHaveBeenCalledOnce());
    rerender({active:false});
    expect(api.clearWindowShape).not.toHaveBeenCalled();
    await act(async()=>{finish();});
    await waitFor(()=>expect(api.clearWindowShape).toHaveBeenCalledOnce());
  });
});
