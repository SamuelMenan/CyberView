/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import SearchBox from "./SearchBox";
import { useUi } from "../../store/ui";
import { STRINGS } from "../../strings";

const field = () => screen.getByRole<HTMLInputElement>("searchbox", { name: STRINGS.toolbar.search });

beforeEach(() => useUi.setState({ search: "", view: "settings" }));
afterEach(cleanup);

it("shows the results in the gallery, from wherever it is used", () => {
  render(<SearchBox hasMedia />);
  fireEvent.change(field(), { target: { value: "dsc" } });
  expect(useUi.getState().search).toBe("dsc");
  expect(useUi.getState().view).toBe("library");
});

it("clears with Escape and with its cross", () => {
  render(<SearchBox hasMedia />);
  fireEvent.change(field(), { target: { value: "dsc" } });
  fireEvent.keyDown(field(), { key: "Escape" });
  expect(useUi.getState().search).toBe("");
  fireEvent.change(field(), { target: { value: "dsc" } });
  fireEvent.click(screen.getByRole("button", { name: STRINGS.library.clearSearch }));
  expect(useUi.getState().search).toBe("");
});

it("is off when there is nothing to search", () => {
  render(<SearchBox hasMedia={false} />);
  expect(field().disabled).toBe(true);
});
