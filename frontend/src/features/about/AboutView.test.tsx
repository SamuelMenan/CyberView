/* @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import AboutView from "./AboutView";
import { STRINGS } from "../../strings";

afterEach(cleanup);

const getVersion = vi.hoisted(() => vi.fn<() => Promise<string>>());
vi.mock("@tauri-apps/api/app", () => ({ getVersion }));

it("shows the version of the installed program", async () => {
  getVersion.mockResolvedValue("1.2.3");
  render(<AboutView />);
  expect(await screen.findByText(`${STRINGS.about.version} 1.2.3`)).toBeTruthy();
  expect(screen.getByText(STRINGS.about.guarantee)).toBeTruthy();
});

it("still explains the program when the version is unknown", async () => {
  getVersion.mockRejectedValue(new Error("no Tauri"));
  render(<AboutView />);
  expect(await screen.findByText(STRINGS.about.purpose)).toBeTruthy();
  expect(screen.queryByText(/Version/)).toBeNull();
});
