/* @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import HomeView from "./HomeView";
import { useDrives } from "../../store/drives";
import type { Drive } from "../../types/media";

afterEach(cleanup);
const card = (mount: string): Drive => ({ mount, label: "NO NAME", total: 100, available: 40, removable: true, hasDcim: true });

/* M9: el modelo se leía del último escaneo, que aquí aún no existe, y era
 * el mismo para todas las tarjetas. */
it("names each card after its own camera", () => {
  useDrives.setState({ drives: [card("E:\\"), card("F:\\")], cameraModels: { "E:\\": "DSC-W1", "F:\\": "DSC-T7" }, known: true });
  render(<HomeView />);
  expect(screen.getByText("DSC-W1")).toBeTruthy();
  expect(screen.getByText("DSC-T7")).toBeTruthy();
  expect(screen.queryByText("NO NAME")).toBeNull();
});
