import { describe, expect, it } from "vitest";
import { installEdgeDebug, isEdgeDebug } from "./fixture";

/* El diagnóstico del canto se instala SIEMPRE desde `main.tsx`, así que lo
 * que hay que asegurar es que sin `?edge=1` y sin pulsar el atajo no toca
 * un solo píxel. El resto —el panel, las medidas— se juzga mirándolo, que
 * es justamente para lo que existe.
 *
 * El orden importa: `installEdgeDebug` guarda si está encendido en estado
 * de módulo, así que el caso apagado va primero o el segundo lo hereda. */

interface FakeStyle {
  backgroundColor: string;
  cssText: string;
}

function fakeDom(search: string) {
  const style = (): FakeStyle => ({ backgroundColor: "", cssText: "" });
  const body = { style: style(), appendChild: () => {} };
  const documentElement = { style: style() };

  (globalThis as unknown as { window: unknown }).window = {
    location: new URL(`http://localhost:1420/${search}`),
    innerWidth: 1200,
    innerHeight: 800,
    devicePixelRatio: 1,
    addEventListener: () => {},
  };
  (globalThis as unknown as { document: unknown }).document = {
    body,
    documentElement,
    createElement: () => ({ style: style(), textContent: "", remove: () => {} }),
    querySelector: () => null,
  };

  return {
    body,
    documentElement,
    cleanup: () => {
      delete (globalThis as unknown as { window?: unknown }).window;
      delete (globalThis as unknown as { document?: unknown }).document;
    },
  };
}

describe("diagnóstico del canto", () => {
  it("sin window no se activa", () => {
    expect(isEdgeDebug()).toBe(false);
  });

  it("sin ?edge=1 no pinta nada", () => {
    const dom = fakeDom("?demo=1");
    try {
      expect(isEdgeDebug()).toBe(false);
      installEdgeDebug();
      expect(dom.body.style.backgroundColor).toBe("");
    } finally {
      dom.cleanup();
    }
  });

  it("con ?edge=1 pinta el magenta que delata los píxeles sin pintar", () => {
    const dom = fakeDom("?edge=1");
    try {
      expect(isEdgeDebug()).toBe(true);
      installEdgeDebug();
      expect(dom.body.style.backgroundColor).toBe("#ff00ff");
      expect(dom.documentElement.style.backgroundColor).toBe("#ff00ff");
    } finally {
      dom.cleanup();
    }
  });
});
