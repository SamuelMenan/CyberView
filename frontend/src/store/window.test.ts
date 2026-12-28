/* @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { chassisSize, LARGE_TEXT_FACTOR, scaleForScreen } from "../utils/scale";

const native = vi.hoisted(() => ({
  isWindowMaximized: vi.fn(), lockToChassis: vi.fn(), maximizeWindow: vi.fn(), onWindowResized: vi.fn(),
  isWindowMinimized: vi.fn(), concealWindow: vi.fn(), revealWindow: vi.fn(),
  restoreWindow: vi.fn(), setWindowFullscreen: vi.fn(), showWindow: vi.fn(), unlockSize: vi.fn(),
}));
vi.mock("../services/window", () => native);
vi.mock("../services/regionQueue", () => ({ casingSettled: async () => {} }));

let maximized = false;
let resized: () => void;
const settle = () => new Promise((done) => setTimeout(done));

/** Un módulo nuevo por test: el estado inicial sale de la preferencia. */
async function start(preferred: "min" | "full", largeText = false) {
  localStorage.setItem("cv.window.mode.v2", preferred);
  vi.resetModules();
  const { useWindow } = await import("./window");
  await useWindow.getState().open({ largeText });
  return useWindow;
}
const chassis = (text = 1) => {
  const { width, height } = chassisSize(scaleForScreen(2560, 1440, text));
  return [width, height];
};

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  maximized = false;
  Object.defineProperty(window, "screen", { configurable: true, value: { width: 2560, height: 1440 } });
  for (const call of Object.values(native)) call.mockResolvedValue(undefined);
  native.isWindowMaximized.mockImplementation(async () => maximized);
  native.maximizeWindow.mockImplementation(async () => { maximized = true; });
  native.onWindowResized.mockImplementation(async (handler: () => void) => { resized = handler; return () => {}; });
});

describe("window owner", () => {
  it("opens in the mode the user left", async () => {
    expect((await start("full")).getState().mode).toBe("full");
    expect(native.unlockSize).toHaveBeenCalled();
    maximized = false;
    expect((await start("min")).getState().mode).toBe("min");
    expect(native.lockToChassis).toHaveBeenLastCalledWith(...chassis());
  });

  it("shows the window even when sizing it fails", async () => {
    native.lockToChassis.mockRejectedValue(new Error("no"));
    await start("full");
    expect(native.showWindow).toHaveBeenCalledOnce();
  });

  it("does not turn a startup hiccup into the saved preference", async () => {
    native.maximizeWindow.mockResolvedValue(undefined);
    await start("full");
    expect(localStorage.getItem("cv.window.mode.v2")).toBe("full");
  });

  /* A7: al volver a la ventana pequeña se calculaba el tamaño sin el
   * ajuste, y el aparato grande quedaba cortado en una ventana chica. */
  it("comes back to a small window that fits large text", async () => {
    const store = await start("full", true);
    native.lockToChassis.mockClear();
    maximized = false;
    resized();
    await settle();
    expect(store.getState().mode).toBe("min");
    expect(native.lockToChassis).toHaveBeenCalledWith(...chassis(LARGE_TEXT_FACTOR));
    expect(localStorage.getItem("cv.window.mode.v2")).toBe("min");
  });

  /* A7: cambiar el ajuste a tamaño completo bloqueaba la ventana. */
  it("keeps the full window free when the text size changes", async () => {
    const store = await start("full");
    native.lockToChassis.mockClear();
    store.getState().setLargeText(true);
    await settle();
    expect(native.lockToChassis).not.toHaveBeenCalled();
    expect(store.getState().scale).toBe(scaleForScreen(2560, 1440, LARGE_TEXT_FACTOR));
    expect(document.documentElement.style.getPropertyValue("--cv-scale")).toBe(String(store.getState().scale));
  });

  it("resizes the small window with the text", async () => {
    const store = await start("min");
    store.getState().setLargeText(true);
    await settle();
    expect(native.lockToChassis).toHaveBeenLastCalledWith(...chassis(LARGE_TEXT_FACTOR));
  });

  it("ignores size changes while fullscreen and recovers after", async () => {
    const store = await start("min");
    native.lockToChassis.mockClear();
    store.getState().setFullscreen(true);
    resized();
    await settle();
    expect(native.lockToChassis).not.toHaveBeenCalled();
    store.getState().setFullscreen(false);
    resized();
    await settle();
    expect(native.lockToChassis).toHaveBeenCalledOnce();
  });

  /* Minimizar en grande encogía el aparato y guardaba «pequeña». */
  it("changes nothing while minimized", async () => {
    const store = await start("full");
    native.lockToChassis.mockClear();
    maximized = false;
    native.isWindowMinimized.mockResolvedValue(true);
    resized();
    await settle();
    expect(store.getState().mode).toBe("full");
    expect(native.lockToChassis).not.toHaveBeenCalled();
    expect(localStorage.getItem("cv.window.mode.v2")).toBe("full");
  });

  it("changes mode out of sight and shows the window at the end", async () => {
    const order: string[] = [];
    const store = await start("full");
    native.concealWindow.mockImplementation(async () => { order.push("conceal"); });
    native.restoreWindow.mockImplementation(async () => { maximized = false; order.push("restore"); });
    native.lockToChassis.mockImplementation(async () => { order.push("fit"); });
    native.revealWindow.mockImplementation(async () => { order.push("reveal"); });
    store.getState().enterMin();
    await settle();
    expect(order).toEqual(["conceal", "restore", "fit", "reveal"]);
  });

  it("shows the window again when Windows refuses the change", async () => {
    const store = await start("min");
    native.revealWindow.mockClear();
    native.maximizeWindow.mockRejectedValue(new Error("no"));
    store.getState().enterFull();
    await settle();
    expect(native.revealWindow).toHaveBeenCalled();
    expect(store.getState().mode).toBe("min");
  });

  it("undoes fullscreen when Windows refuses", async () => {
    const store = await start("min");
    native.setWindowFullscreen.mockRejectedValue(new Error("no"));
    store.getState().setFullscreen(true);
    await settle();
    expect(store.getState().fullscreen).toBe(false);
  });
});
