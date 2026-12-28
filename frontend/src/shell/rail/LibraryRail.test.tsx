/* @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import LibraryRail from "./LibraryRail";

const tabs = [{ id: "all", label: "ALL MEDIA" }, { id: "video", label: "VIDEOS" }];

it("highlights only the section being shown", () => {
  render(<LibraryRail tabs={tabs} active="video" onSelect={() => {}} icons={false} />);
  expect(screen.getByText("VIDEOS").className).toContain("is-active");
  expect(screen.getByText("ALL MEDIA").className).toBe("rail-tab");
});
