import { describe, expect, it } from "vitest";
import { applyEdgeDebug, isEdgeDebug } from "./fixture";

describe("fixture dev tools", () => {
  it("returns false in node environment without window", () => {
    expect(isEdgeDebug()).toBe(false);
  });

  it("handles mock window with edge=1 and sets magenta background", () => {
    const mockDocument = {
      body: { style: { backgroundColor: "" } },
      documentElement: { style: { backgroundColor: "" } },
    };
    (globalThis as unknown as { window: unknown }).window = {
      location: new URL("http://localhost:1420/?edge=1"),
      innerWidth: 1200,
      innerHeight: 800,
      devicePixelRatio: 1,
    };
    (globalThis as unknown as { document: unknown }).document = mockDocument;

    try {
      expect(isEdgeDebug()).toBe(true);
      applyEdgeDebug();
      expect(mockDocument.body.style.backgroundColor).toBe("#ff00ff");
      expect(mockDocument.documentElement.style.backgroundColor).toBe("#ff00ff");
    } finally {
      delete (globalThis as unknown as { window?: unknown }).window;
      delete (globalThis as unknown as { document?: unknown }).document;
    }
  });

  it("does nothing when edge is not 1", () => {
    const mockDocument = {
      body: { style: { backgroundColor: "" } },
      documentElement: { style: { backgroundColor: "" } },
    };
    (globalThis as unknown as { window: unknown }).window = {
      location: new URL("http://localhost:1420/?demo=1"),
    };
    (globalThis as unknown as { document: unknown }).document = mockDocument;

    try {
      expect(isEdgeDebug()).toBe(false);
      applyEdgeDebug();
      expect(mockDocument.body.style.backgroundColor).toBe("");
    } finally {
      delete (globalThis as unknown as { window?: unknown }).window;
      delete (globalThis as unknown as { document?: unknown }).document;
    }
  });
});
