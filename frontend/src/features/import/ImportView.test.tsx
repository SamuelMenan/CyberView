/* @vitest-environment jsdom */
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ planImport: vi.fn(), cancelPlan: vi.fn(), verifyEntries: vi.fn(), defaultDestination: vi.fn() }));
vi.mock("../../services/import", () => api);
const rows = vi.hoisted(() => ({ drawn: 0 }));
vi.mock("./ImportRow", async (original) => {
  const real = await original<typeof import("./ImportRow")>();
  return { ...real, default: () => { rows.drawn++; return <div className="row" />; } };
});
import ImportView from "./ImportView";
import { useImportRun } from "../../store/importRun";
import { useLibrary } from "../../store/library";
import { useSettings } from "../../store/settings";
import { useUi } from "../../store/ui";
import { STRINGS } from "../../strings";

const entries = Array.from({ length: 4000 }, (_, n) => ({
  id: `e${n}`, source: `E:/${n}.JPG`, destination: `D:/${n}.JPG`, fileName: `${n}.JPG`, size: 10, modified: 1, status: "new", existing: null }));
const plan = { id: "plan", destinationRoot: "D:", freeBytes: null, entries, totals: { new: 4000, conflicts: 0, duplicates: 0, skipped: 0, bytes: 40000 } };

beforeEach(() => {
  vi.resetAllMocks();
  api.cancelPlan.mockResolvedValue(true);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("import-scroll") ? 400 : 20;
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(400);
  useSettings.setState({ destination: "D:" });
  useLibrary.setState({ items: [{ id: "a", path: "E:/0.JPG", fileName: "0.JPG", kind: "image", size: 10, modified: 1, rating: 0, turns: 0, imported: false }] });
  useImportRun.setState({ status: "idle", summary: null, error: null, failures: [] });
  rows.drawn = 0;
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/* A6: 4.000 filas montadas y 108 ms por cada archivo copiado. */
it("mounts only the visible rows and leaves them alone while copying", async () => {
  api.planImport.mockResolvedValue(plan);
  const { container } = render(<ImportView />);
  await waitFor(() => expect(container.querySelectorAll(".row").length).toBeGreaterThan(10));
  expect(container.querySelectorAll(".row").length).toBeLessThan(60);
  act(() => useImportRun.setState({ status: "running", total: 4000 }));
  const before = rows.drawn;
  act(() => useImportRun.setState({ done: 1 }));
  act(() => useImportRun.setState({ done: 2 }));
  expect(rows.drawn).toBe(before);
  expect(container.textContent).toContain("2/4000");
});

/* El motivo salía en gris y, debajo, «no hay nada que importar». */
it("says clearly that the card cannot be the destination, and nothing else", async () => {
  api.planImport.mockRejectedValue({ code: "destination-is-source", message: "CyberView never writes to the source." });
  render(<ImportView />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toBe("CyberView never writes to the source.");
  expect(alert.className).toBe("cv-err");
  expect(screen.queryByText(STRINGS.import.empty)).toBeNull();
});

it("shows how the plan is going and lets go of it", async () => {
  let report!: (event: { requestId: string; done: number; total: number }) => void;
  api.planImport.mockImplementation((_id, _sources, _folder, onProgress) => { report = onProgress; return new Promise(() => {}); });
  render(<ImportView />);
  act(() => report({ requestId: "x", done: 1200, total: 4000 }));
  expect(document.querySelector(".import-status")?.textContent).toContain("1200/4000");
  screen.getByText(STRINGS.import.cancel).click();
  expect(useUi.getState().view).toBe("library");
});

/* Decía «UNREADABLE 4» de cuatro archivos que se habían omitido adrede. */
it("does not call unreadable what was skipped on purpose", async () => {
  api.planImport.mockResolvedValue(plan);
  const { container } = render(<ImportView />);
  await waitFor(() => expect(container.querySelector(".row")).toBeTruthy());
  act(() => useImportRun.setState({ status: "done", summary: { copied: 1, skipped: 4, failed: 0, bytes: 10, cancelled: false } }));
  expect(container.querySelector(".import-foot")?.textContent).toContain("Skipped 4");
});
