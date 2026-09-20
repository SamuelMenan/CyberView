/* La escala decide el tamaño de la ventana, así que un error aquí se ve
 * como un aparato ridículo o ilegible en cuanto alguien abre la app en
 * otro monitor.
 */

import { describe, expect, it } from "vitest";

import { chassisSize, scaleForScreen } from "./scale";

describe("scaleForScreen", () => {
  /* La escala de diseño de la sesión 4 sigue siendo el suelo, así que el
   * chasis nunca se dibuja más pequeño de aquello para lo que se midió. */
  it("la escala de diseño es el suelo, y da el chasis original", () => {
    expect(scaleForScreen(1024, 768)).toBe(1.75);
    expect(chassisSize(1.75)).toEqual({ width: 1285, height: 774 });
  });

  /* Lo que se pidió: en un monitor grande el aparato tiene que ocupar, no
   * quedarse como una pastilla en una esquina. Se mide sobre pantallas de
   * proporción normal — en un ultrapanorámico manda la altura, y ahí
   * ocupar tres cuartos del ancho sería una ventana absurda. */
  it("ocupa buena parte de una pantalla de proporción normal", () => {
    for (const [w, h] of [
      [1920, 1080],
      [2560, 1440],
      [3840, 2160],
    ]) {
      const { width } = chassisSize(scaleForScreen(w, h));
      expect(width / w).toBeGreaterThan(0.6);
    }
  });

  /* En un ultrapanorámico la altura tiene que limitar: una ventana de
   * 2580 px de ancho no la quiere nadie, y el pie se saldría igualmente. */
  it("en un ultrapanorámico manda la altura, no el ancho", () => {
    expect(scaleForScreen(3440, 1440)).toBe(scaleForScreen(2560, 1440));

    const { height } = chassisSize(scaleForScreen(3440, 1440));
    expect(height / 1440).toBeGreaterThan(0.7);
  });

  it("crece en pantallas más grandes", () => {
    expect(scaleForScreen(2560, 1440)).toBeGreaterThan(1.75);
    expect(scaleForScreen(3840, 2160)).toBeGreaterThan(scaleForScreen(2560, 1440));
  });

  /* Manda la dimensión apretada: de nada sirve encajar a lo ancho si el
   * pie se sale por abajo. */
  it("manda la dimensión más apretada", () => {
    // Muy ancha pero baja: la altura tiene que limitar, o el pie se sale.
    expect(scaleForScreen(5120, 1080)).toBe(scaleForScreen(1920, 1080));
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

  /* Sigue siendo una ventana, no la pantalla: tiene que quedar sitio para
   * la barra de tareas y para saber que hay un escritorio detrás. */
  it("deja sitio para la barra de tareas", () => {
    for (const [w, h] of [
      [1920, 1080],
      [2560, 1440],
      [3840, 2160],
    ]) {
      const { width, height } = chassisSize(scaleForScreen(w, h));
      expect(width).toBeLessThan(w);
      expect(h - height).toBeGreaterThan(60);
    }
  });
});
