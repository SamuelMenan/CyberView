import { describe, expect, it } from "vitest";
import { shellPaths } from "./ShellFrame";

describe("shellPaths", () => {
  it("computes outline and upper coordinates at scale 2", () => {
    const u = 2;
    const geo = {
      "--cv-u": u,
      "--cv-wing-out": 26 * u,
      "--cv-wing-top": 32 * u,
      "--cv-wing-bottom": 196 * u,
      "--cv-plate-y": 423 * u,
      "--cv-scoop": 15 * u,
      "--cv-radius-shell": 7 * u,
      "--cv-radius-shell-tl": 18 * u,
      "--cv-radius-chrome": 7 * u,
    };

    const frame = { w: 1468, h: 884, geo };
    const parts = shellPaths(frame);

    expect(parts.outline).toContain("L0 ");
    expect(parts.upper).toContain("L0 ");
  });
});
