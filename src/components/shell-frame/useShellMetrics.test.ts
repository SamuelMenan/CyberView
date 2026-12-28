/* @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useShellMetrics } from "./useShellMetrics";
let observerCallback: ()=>void;
let disconnected: () => void;
let frames: Map<number, FrameRequestCallback>;
let unit: number;
let sequence=0;
beforeEach(()=>{
  frames=new Map();unit=1.75;
    disconnected=vi.fn<() => void>();
  vi.stubGlobal("ResizeObserver",class {
    constructor(callback:()=>void) {observerCallback=callback;}
    observe() {} disconnect() {disconnected();}
  });
  vi.stubGlobal("requestAnimationFrame",(callback:FrameRequestCallback)=>{frames.set(++sequence,callback);return sequence;});
  vi.stubGlobal("cancelAnimationFrame",(id:number)=>frames.delete(id));
  vi.spyOn(window,"getComputedStyle").mockImplementation(()=>({height:String(unit)}) as CSSStyleDeclaration);
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();document.body.replaceChildren();});
function flush() {
  act(()=>{const pending=[...frames.values()];frames.clear();pending.forEach(callback=>callback(0));});
}
describe("shell measurement",()=>{
  it("coalesces observer work, preserves equal metrics and cleans up",()=>{
    const element=document.createElement("div");document.body.append(element);
    vi.spyOn(element,"getBoundingClientRect").mockReturnValue({width:1285,height:774} as DOMRect);
    const ref={current:element};
    const {result,unmount}=renderHook(()=>useShellMetrics(ref));
    observerCallback();observerCallback();
    expect(frames.size).toBe(1);
    flush();
    expect(result.current?.w).toBe(1285);
    expect(element.children.length).toBe(0);
    const previous=result.current;
    observerCallback();flush();expect(result.current).toBe(previous);
    observerCallback();unmount();
    expect(disconnected).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
  });
  it("remeasures when the root scale changes without a container resize",async()=>{
    const element=document.createElement("div");document.body.append(element);
    vi.spyOn(element,"getBoundingClientRect").mockReturnValue({width:1285,height:774} as DOMRect);
    const {result}=renderHook(()=>useShellMetrics({current:element}));
    flush();expect(result.current?.geo["--cv-u"]).toBe(1.75);
    unit=2;
    await act(async()=>{document.documentElement.style.setProperty("--cv-scale","2");});
    flush();expect(result.current?.geo["--cv-u"]).toBe(2);
  });
});
