/* @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../services/window", () => ({ setWindowFullscreen: vi.fn().mockResolvedValue(undefined) }));
import { useUi } from "./ui";
import { useWindow } from "./window";

const ui = () => useUi.getState();
beforeEach(() => {
  useUi.setState({ view: "viewer", filter: "all", statusVisible: false, filmstripVisible: false });
  useWindow.setState({ fullscreen: false });
});

describe("screens", () => {
  it("shows the status strip or the thumbnails, never both", () => {
    ui().setStatusVisible(true);
    ui().setFilmstripVisible(true);
    expect(ui().statusVisible).toBe(false);
    ui().setStatusVisible(true);
    expect(ui().filmstripVisible).toBe(false);
  });

  it("leaves fullscreen when leaving the viewer", () => {
    useWindow.getState().setFullscreen(true);
    ui().setView("library");
    expect(useWindow.getState().fullscreen).toBe(false);
  });

  /* Fallaba: el riel salía del visor sin apagar la tira, y quedaba una
   * franja vacía al pie de la biblioteca. */
  it.each([
    ["a view", () => ui().setView("settings")],
    ["a filter", () => ui().setFilter("image")],
  ])("puts away the viewer strips when choosing %s", (_, leave) => {
    ui().setFilmstripVisible(true);
    leave();
    expect(ui()).toMatchObject({ statusVisible: false, filmstripVisible: false });
  });
});
