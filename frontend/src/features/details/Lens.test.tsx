/* @vitest-environment jsdom */
import { render } from "@testing-library/react";
import { expect, it } from "vitest";

import Lens from "./Lens";

const opening = (fNumber: number | null) => {
  const { container } = render(<Lens fNumber={fNumber} />);
  return Number(container.querySelector("g")!.style.getPropertyValue("--open"));
};

it("opens wider the smaller the f-number, and never leaves the ring", () => {
  const steps = [0.95, 2.8, 3.5, 5.6, 8, 32].map(opening);
  expect(steps).toEqual([...steps].sort((a, b) => b - a));
  expect(steps[0]).toBeLessThan(100);
  expect(steps[steps.length - 1]).toBeGreaterThan(0);
});

it("hides the blades when there is no aperture to show", () => {
  /* El hueco es un hexágono: para no asomar, hasta sus lados quedan fuera. */
  expect(opening(null) * Math.cos(Math.PI / 6)).toBeGreaterThan(100);
});
