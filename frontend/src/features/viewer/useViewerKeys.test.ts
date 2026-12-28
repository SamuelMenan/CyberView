/* @vitest-environment jsdom */
import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useViewerKeys } from "./useViewerKeys";
afterEach(() => { cleanup(); document.body.replaceChildren(); });
const actions = () => ({ close:vi.fn(), fullscreen:false, setFullscreen:vi.fn(), step:vi.fn(), toEdge:vi.fn(),
  toggle:vi.fn(), volume:0.5, setVolume:vi.fn(), toggleMute:vi.fn() });
describe("viewer keyboard", () => {
  it("does not control video audio while viewing a photograph", () => {
    const controls = actions();
    renderHook(() => useViewerKeys({ ...controls, isVideo: false }));
    for (const key of ["ArrowUp", "ArrowDown", "m", " "]) fireEvent.keyDown(document, { key });
    expect(controls.toggle).not.toHaveBeenCalled();
    expect(controls.setVolume).not.toHaveBeenCalled();
    expect(controls.toggleMute).not.toHaveBeenCalled();
    expect(controls.close).toHaveBeenCalledOnce();
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(controls.step).toHaveBeenCalledWith(1);
    fireEvent.keyDown(document, { key: "End" });
    expect(controls.toEdge).toHaveBeenCalledWith(1);
  });
  it("navigates and gives Escape one level at a time", () => {
    const controls=actions();
    const {rerender}=renderHook(({fullscreen})=>useViewerKeys({...controls,fullscreen}), {initialProps:{fullscreen:true}});
    fireEvent.keyDown(document,{key:"Escape"});
    expect(controls.setFullscreen).toHaveBeenCalledWith(false);
    expect(controls.close).not.toHaveBeenCalled();
    rerender({fullscreen:false});
    fireEvent.keyDown(document,{key:"Escape"});
    expect(controls.close).toHaveBeenCalledOnce();
    fireEvent.keyDown(document,{key:"ArrowRight"});
    expect(controls.step).toHaveBeenCalledWith(1);
  });
  it("leaves text, focused controls and menu keys with their owners", () => {
    const controls=actions();
    renderHook(()=>useViewerKeys(controls));
    for (const tag of ["input","textarea","select","button"]) {
      const element=document.createElement(tag);
      document.body.append(element);
      fireEvent.keyDown(element,{key:" "});
      fireEvent.keyDown(element,{key:"ArrowRight"});
    }
    const menu=document.createElement("div"); menu.setAttribute("role","menu"); document.body.append(menu);
    fireEvent.keyDown(menu,{key:"Escape"});
    expect(controls.toggle).not.toHaveBeenCalled();
    expect(controls.step).not.toHaveBeenCalled();
    expect(controls.close).not.toHaveBeenCalled();
  });
  it("does not steal modified or already handled keys and cleans up on unmount", () => {
    const controls=actions();
    const {unmount}=renderHook(()=>useViewerKeys(controls));
    fireEvent.keyDown(document,{key:"m",ctrlKey:true});
    const event=new KeyboardEvent("keydown",{key:"ArrowRight",cancelable:true});event.preventDefault();document.dispatchEvent(event);
    expect(controls.step).not.toHaveBeenCalled();
    expect(controls.toggleMute).not.toHaveBeenCalled();
    unmount();fireEvent.keyDown(document,{key:" "});
    expect(controls.toggle).not.toHaveBeenCalled();
  });
});
