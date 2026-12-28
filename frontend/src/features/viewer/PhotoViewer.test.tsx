/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PhotoViewer from "./PhotoViewer";
import { STRINGS } from "../../strings";

let width = 800, height = 600;
let resize: () => void;
beforeEach(() => {
  width = 800; height = 600;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => height);
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { resize = callback; }
    observe() {} disconnect() {}
  });
  vi.stubGlobal("matchMedia", () => ({ addEventListener() {}, removeEventListener() {} }));
  Object.defineProperty(window, "devicePixelRatio", { value: 1, configurable: true });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function mount() {
  const onReady = vi.fn(), remember = vi.fn();
  const view = render(<PhotoViewer src="/photo.jpg" name="DSC.JPG" onReady={onReady} memory={null} remember={remember} />);
  const img = screen.getByAltText("DSC.JPG") as HTMLImageElement;
  Object.defineProperties(img, { naturalWidth: { value: 4000 }, naturalHeight: { value: 3000 } });
  fireEvent.load(img);
  return { ...view, img, onReady, remember };
}
describe("photo viewer interactions", () => {
  it("fits the full original, measures resize and supports actual pixels", () => {
    const { img } = mount();
    expect(img.style.transform).toContain("scale(0.2)");
    fireEvent.click(screen.getByTitle(STRINGS.viewer.actualSize));
    expect(img.style.transform).toContain("scale(1)");
    Object.defineProperty(window, "devicePixelRatio", { value: 2, configurable: true });
    fireEvent.click(screen.getByTitle(STRINGS.viewer.actualSize));
    expect(img.style.transform).toContain("scale(0.5)");
    width = 400; height = 300;
    act(() => resize());
    expect(img.style.transform).toContain("scale(0.5)");
    fireEvent.click(screen.getByTitle(STRINGS.viewer.fitHint));
    expect(img.style.transform).toContain("scale(0.1)");
  });
  it("wheel zoom consumes the event and double click returns to fit", () => {
    const { img } = mount();
    const viewport = img.parentElement!;
    const wheel = new WheelEvent("wheel", { deltaY: -100, clientX: 400, clientY: 300, bubbles: true, cancelable: true });
    act(() => viewport.dispatchEvent(wheel));
    expect(wheel.defaultPrevented).toBe(true);
    expect(screen.getByRole("combobox").getAttribute("disabled")).toBe(null);
    expect(img.style.transform).not.toContain("scale(0.2)");
    fireEvent.doubleClick(viewport);
    expect(img.style.transform).toContain("scale(0.2)");
  });
  it("has useful failure and retry states without blocking navigation", () => {
    const { img, onReady } = mount();
    fireEvent.error(img);
    expect(screen.getByRole("status").textContent).toContain(STRINGS.viewer.imageError);
    expect(onReady).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByText(STRINGS.viewer.retry));
    expect(screen.getByRole("status").textContent).toContain(STRINGS.viewer.loading);
  });
  it("rotates only the view and refits a portrait into the same viewport", () => {
    const { img } = mount();
    fireEvent.click(screen.getByTitle(STRINGS.viewer.rotate));
    expect(img.style.transform).toContain("rotate(90deg) scale(0.15)");
    expect(img.getAttribute("src")).toBe("/photo.jpg");
  });
  it("opens turned the way it was left and follows the menu the short way", () => {
    const props = { src: "/photo.jpg", name: "photo.jpg", onReady: () => {}, memory: null, remember: () => {} };
    const { rerender } = render(<PhotoViewer {...props} turns={1} />);
    const angle = () => screen.getByAltText("photo.jpg").style.transform.match(/rotate\((-?\d+)deg/)?.[1];
    expect(angle()).toBe("90");
    rerender(<PhotoViewer {...props} turns={0} />);
    expect(angle()).toBe("0");
    rerender(<PhotoViewer {...props} turns={3} />);
    expect(angle()).toBe("-90");
  });
  it("photo shortcuts leave an input alone", () => {
    const { img } = mount();
    fireEvent.keyDown(document, { key: "1" });
    expect(img.style.transform).toContain("scale(1)");
    const input = document.createElement("input"); document.body.append(input);
    fireEvent.keyDown(input, { key: "0" });
    expect(img.style.transform).toContain("scale(1)");
    input.remove();
  });
});
