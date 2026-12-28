/* @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { useLibrary } from "../../store/library";
import { useUi } from "../../store/ui";
import type { MediaItem } from "../../types/media";
import SummaryView from "./SummaryView";

const file = (id: string): MediaItem =>
  ({ id, path: id, fileName: `${id}.JPG`, size: 1, modified: 1e12, kind: "image", rating: 0, turns: 0, imported: false });
const from = (id: string, camera: string) =>
  ({ id, camera, takenAt: null, width: null, height: null, duration: null });

it("shows only what one bar counts, without the filters there were", () => {
  useLibrary.setState({
    items: [file("a"), file("b")],
    detailed: true,
    details: new Map([["a", from("a", "DSC-W5")], ["b", from("b", "DSC-H70")]]),
  });
  useUi.setState({ view: "summary", filter: "video", minRating: 3 });
  render(<SummaryView />);
  fireEvent.click(screen.getByText("DSC-W5"));
  expect(useUi.getState()).toMatchObject({ view: "library", filter: "all", minRating: 0, search: "DSC-W5" });
});
