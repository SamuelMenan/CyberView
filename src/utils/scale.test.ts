/* La escala decide el tamaño de la ventana, así que un error aquí se ve
 * como un aparato ridículo o ilegible en cuanto alguien abre la app en
 * otro monitor.
 */

import { describe, expect, it } from "vitest";

import { chassisSize, scaleForScreen } from "./scale";

describe("scaleForScreen", () => {
  /* La garantía que hace seguro el cambio: en Full HD sale exactamente la
   * escala con la que se diseñó todo en la sesión 4, así que el aparato
   * mide lo mismo que siempre. */
  it("en 1920×1080 da la escala de diseño", () => {
    expect(scaleForScreen(1920, 1080)).toBe(1.75);
    expect(chassisSize(1.75)).toEqual({ width: 1285, height: 774 });
  });

  it("crece en pantallas más grandes", () => {
    expect(scaleForScreen(2560, 1440)).toBeGreaterThan(1.75);
    expect(scaleForScreen(3840, 2160)).toBeGreaterThan(scaleForScreen(2560, 1440));
  });

  /* Manda la dimensión apretada: de nada sirve encajar a lo ancho si el
   * pie se sale por abajo. */
  it("manda la dimensión más apretada", () => {
    // Muy ancha pero baja: la altura tiene que limitar.
    const wide = scaleForScreen(5120, 1080);
    expect(wide).toBe(scaleForScreen(1920, 1080));
  });

  it("nunca baja del suelo ni pasa del techo", () => {
    expect(scaleForScreen(640, 480)).toBe(1.75);
    expect(scaleForScreen(15360, 8640)).toBeLessThanOrEqual(3.5);
  });

  /* Una pantalla absurda no debe producir una ventana absurda. */
  it("aguanta valores imposibles", () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(scaleForScreen(bad, 1080)).toBe(1.75);
      expect(scaleForScreen(1920, bad)).toBe(1.75);
    }
  });

  it("se redondea a cuartos, para que una unidad valga píxeles previsibles", () => {
    for (const [w, h] of [
      [1920, 1080],
      [2560, 1440],
      [3440, 1440],
      [3840, 2160],
    ]) {
      const scale = scaleForScreen(w, h);
      expect((scale * 4) % 1).toBe(0);
    }
  });

  /* El aparato convive con otras ventanas: no se apodera del escritorio. */
  it("deja sitio alrededor", () => {
    const { width, height } = chassisSize(scaleForScreen(2560, 1440));
    expect(width).toBeLessThan(2560 * 0.8);
    expect(height).toBeLessThan(1440 * 0.85);
  });
});
