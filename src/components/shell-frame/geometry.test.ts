// @ts-expect-error Node types are intentionally absent from the frontend.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { rectPaths, shellPaths } from "./geometry";

// Stable geometry fixtures for the rounded transport corner and clean upper-left rim.
const baseline = [
  {
    "frame": {
      "w": 734,
      "h": 442,
      "geo": {
        "--cv-u": 1,
        "--cv-wing-out": 26,
        "--cv-wing-top": 32,
        "--cv-wing-bottom": 196,
        "--cv-plate-y": 423,
        "--cv-scoop": 15,
        "--cv-radius-shell": 7,
        "--cv-radius-shell-tl": 18,
        "--cv-radius-chrome": 14
      }
    },
    "hash": "b4b886c67e49d585e639d33eeb500f35b9c24f1cf26a3205124674247fbd8d01"
  },
  {
    "frame": {
      "w": 1285,
      "h": 774,
      "geo": {
        "--cv-u": 1.75,
        "--cv-wing-out": 45.5,
        "--cv-wing-top": 56,
        "--cv-wing-bottom": 343,
        "--cv-plate-y": 740.25,
        "--cv-scoop": 26.25,
        "--cv-radius-shell": 12.25,
        "--cv-radius-shell-tl": 31.5,
        "--cv-radius-chrome": 24.5
      }
    },
    "hash": "401d9839496d0f4d8eff5415668e91a19a00e9aeb2352f8fbc7312368294d4b0"
  },
  {
    "frame": {
      "w": 1468,
      "h": 884,
      "geo": {
        "--cv-u": 2,
        "--cv-wing-out": 52,
        "--cv-wing-top": 64,
        "--cv-wing-bottom": 392,
        "--cv-plate-y": 846,
        "--cv-scoop": 30,
        "--cv-radius-shell": 14,
        "--cv-radius-shell-tl": 36,
        "--cv-radius-chrome": 28
      }
    },
    "hash": "6b8568d6df8e58def4e993ff1f7c2158d76b430b0363018c3eb418c9d3b5f831"
  },
  {
    "frame": {
      "w": 2019,
      "h": 1216,
      "geo": {
        "--cv-u": 2.75,
        "--cv-wing-out": 71.5,
        "--cv-wing-top": 88,
        "--cv-wing-bottom": 539,
        "--cv-plate-y": 1163.25,
        "--cv-scoop": 41.25,
        "--cv-radius-shell": 19.25,
        "--cv-radius-shell-tl": 49.5,
        "--cv-radius-chrome": 38.5
      }
    },
    "hash": "f75670d9a599316cc86eced1aedc06347f9a05be55c1152fa320301d56860ee0"
  },
  {
    "frame": {
      "w": 2569,
      "h": 1547,
      "geo": {
        "--cv-u": 3.5,
        "--cv-wing-out": 91,
        "--cv-wing-top": 112,
        "--cv-wing-bottom": 686,
        "--cv-plate-y": 1480.5,
        "--cv-scoop": 52.5,
        "--cv-radius-shell": 24.5,
        "--cv-radius-shell-tl": 63,
        "--cv-radius-chrome": 49
      }
    },
    "hash": "b8c761b06baa9b8f3de86d2deeb172a3f1b8e6dba8dcef91bd7192094ae5023b"
  }
];
describe("shell geometry", () => {
  it.each(baseline)("matches documented geometry at scale $frame.geo.--cv-u", ({frame, hash}) => {
    expect(createHash("sha256").update(JSON.stringify((({outline, outlineEdge, upperPlate, topRim, transportSurface}) => ({outline, outlineEdge, upper:upperPlate, rim:topRim, pill:transportSurface}))(shellPaths(frame)))).digest("hex")).toBe(hash);
  });
  it("uses a rectangle in full mode", () => {
    expect(rectPaths(baseline[1].frame)).toEqual({
      outline: "M0 0 H1284 V773 H0 Z", outlineEdge: "", upperPlate: "", topRim: "", transportSurface: "",
    });
  });
  it("keeps degenerate sizes empty and small paths finite", () => {
    const frame = baseline[0].frame;
    expect(shellPaths({...frame,w:0}).outline).toBe("");
    for (const [w,h] of [[110,90],[734,442],[1800,900]]) {
      for (const path of Object.values(shellPaths({...frame,w,h}))) {
        expect(path).not.toMatch(/NaN|Infinity/);
      }
    }
  });
});
