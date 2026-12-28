import { expect, it } from "vitest";
import { shellPaths, transportBounds as oldBounds } from "../../components/shell-frame/geometry";
import { skinSilhouette, transportBounds } from "./silhouette";

/* Mientras convivan: la silueta nueva es la vieja, punto por punto. */
it("draws exactly what the old frame drew", () => {
  for (let u = 1; u <= 3.5; u += 0.25) for (const w of [120, 700, 734, 735.4, 800, 960]) for (const h of [90, 430, 442, 442.7, 516]) {
    const geo = { "--cv-u": u, "--cv-wing-out": 26 * u, "--cv-wing-top": 32 * u, "--cv-wing-bottom": 196 * u, "--cv-plate-y": 423 * u,
      "--cv-scoop": 15 * u, "--cv-radius-shell": 7 * u, "--cv-radius-shell-tl": 18 * u, "--cv-radius-chrome": 14 * u };
    const size = { width: w * u, height: h * u, unit: u };
    expect(skinSilhouette(size)).toEqual(shellPaths({ w: w * u, h: h * u, geo }));
    expect(transportBounds(size)).toEqual(oldBounds({ w: w * u, h: h * u, geo }));
  }
});
