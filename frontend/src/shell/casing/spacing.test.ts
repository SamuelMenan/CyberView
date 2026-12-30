import { expect, it } from "vitest";
import { FULL, PLATES, SHARED, SILHOUETTE } from "./measures";
import { planCasing, type Rect } from "./plan";

const right = (r: Rect) => r.x + r.width;
const foot = (r: Rect) => r.y + r.height;

/* La queja que trajo esto: cada parte llevaba un aire distinto, de 2 a 11. */
it("leaves the same gap everywhere in the small window", () => {
  const { slots } = planCasing({ mode: "min", width: 734, height: 442, unit: 1, readout: true, side: true });
  const { windowButtons, orb, rail, stage, side, status, transport, search } = slots as Record<string, Rect>;
  const body = 26;
  expect([
    rail.x - body, stage.x - right(rail), side.x - right(stage),
    734 - right(side), 734 - right(status), 734 - right(transport), 734 - right(windowButtons),
    windowButtons.y, windowButtons.x - right(search),
    status.y - foot(stage), status.y - foot(side), transport.y - foot(status),
  ]).toEqual(Array(12).fill(SHARED.gap));
  expect([orb.x - body, orb.y - SILHOUETTE.tab, rail.y - foot(orb)]).toEqual(Array(3).fill(SHARED.orb.ring));
  /* Las tres cajas, a la misma altura. */
  expect([stage.y, side.y]).toEqual([rail.y, rail.y]);
});

it("leaves the same gap around the plates at full size", () => {
  const { slots, screen } = planCasing({ mode: "full", width: 960, height: 516, unit: 1, readout: true, side: true });
  const { orb, rail, transport, search } = slots as Record<string, Rect>;
  const { margin } = PLATES;
  const plateTop = FULL.title + FULL.menu;
  expect([
    orb.x - margin, orb.y - plateTop - PLATES.edge, rail.y - foot(orb), screen!.y - foot(orb), rail.x - margin, screen!.x - right(rail),
    960 - margin - right(screen!), 960 - margin - right(transport), 960 - margin - right(search),
    search.y - plateTop - PLATES.shoulder, transport.y - foot(screen!), 516 - margin - foot(transport),
  ]).toEqual(Array(12).fill(SHARED.gap));
});
