/* @vitest-environment jsdom */
import { expect, it } from "vitest";

import { hideBrokenImages } from "./brokenImages";

it("hides an image that never came, and shows it again if it does", () => {
  const stop = hideBrokenImages();
  const image = document.body.appendChild(document.createElement("img"));
  image.dispatchEvent(new Event("error"));
  expect(image.hasAttribute("data-broken")).toBe(true);
  image.dispatchEvent(new Event("load"));
  expect(image.hasAttribute("data-broken")).toBe(false);
  stop();
});
