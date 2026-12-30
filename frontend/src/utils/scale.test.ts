/* La escala decide el tamaño de la ventana, así que un error aquí se ve
 * como un aparato ridículo o ilegible en cuanto alguien abre la app en
 * otro monitor.
 */

import { describe, expect, it } from "vitest";

import { bodySize, CHASSIS_DU, chassisSize, scaleForScreen } from "./scale";

describe("scaleForScreen", () => {
  /* La escala de diseño de la sesión 4 sigue siendo el suelo, así que el
   * chasis nunca se dibuja más pequeño de aquello para lo que se midió. */
  it("la escala de diseño es el suelo, y da el chasis original", () => {
    expect(scaleForScreen(1024, 768)).toBe(1.75);
    expect(chassisSize(1.75)).toEqual({ width: 1320, height: 823 });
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

  it("la ventana entera, con el metal, cabe sin texto grande", () => {
    for (const [w, h] of [[1920, 1080], [2560, 1440], [3840, 2160]] as const) {
      const { width, height } = chassisSize(scaleForScreen(w, h));
      expect(width).toBeLessThan(w);
      expect(height).toBeLessThan(h);
    }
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

  /* El aparato convive con otras ventanas: no se apodera del escritorio. */
  it("deja sitio alrededor", () => {
    const { width, height } = bodySize(scaleForScreen(2560, 1440));
    expect(width).toBeLessThan(2560 * 0.85);
    expect(height).toBeLessThan(1440 * 0.9);
  });
});

/* ── "Texto grande", y el monitor de árbitro ───────────────────────── */

describe("scaleForScreen con texto grande", () => {
  /* La cuenta de siempre no cambia: 0.8 siempre es menos que el 0.95 del
   * tope, así que con el texto normal el tope no ata nunca. */
  it("sin texto grande da exactamente lo de antes", () => {
    for (const [w, h] of [
      [1920, 1080],
      [2560, 1440],
      [1366, 768],
      [3840, 2160],
    ]) {
      expect(scaleForScreen(w, h, 1)).toBe(scaleForScreen(w, h));
    }
  });

  /* En un monitor con sitio, el aparato crece. */
  it("agranda el aparato cuando la pantalla da de sí", () => {
    const normal = scaleForScreen(2560, 1440);
    const large = scaleForScreen(2560, 1440, 1.25);

    expect(large).toBeGreaterThan(normal);
  });

  /* En 4K el techo ya está tocado sin texto grande, así que el ajuste no
   * puede hacer nada — y eso está bien: a esa escala el problema que
   * resuelve no existe. Se deja escrito para que no parezca un fallo. */
  it("en 4K el techo ya estaba tocado y el ajuste no cambia nada", () => {
    expect(scaleForScreen(3840, 2160)).toBe(3.5);
    expect(scaleForScreen(3840, 2160, 1.25)).toBe(3.5);
  });

  /* Y en uno normal se aplica lo que quepa, no lo que se pida: un chasis
   * más alto que la pantalla no es accesible, es inservible. */
  it("nunca pide más de lo que cabe en la pantalla", () => {
    const large = scaleForScreen(1920, 1080, 1.25);

    expect(large * CHASSIS_DU.width).toBeLessThanOrEqual(1920);
    expect(large * CHASSIS_DU.height).toBeLessThanOrEqual(1080);
  });

  it("sigue creciendo algo aunque el tope apriete", () => {
    expect(scaleForScreen(1920, 1080, 1.25)).toBeGreaterThan(scaleForScreen(1920, 1080));
  });

  /* El suelo manda sobre todo lo demás: en una pantalla diminuta el
   * aparato mide lo que siempre midió, con texto grande o sin él. */
  it("respeta el suelo en una pantalla pequeña", () => {
    expect(scaleForScreen(1024, 768, 1.25)).toBe(1.75);
  });

  /* Un factor absurdo no debe producir un chasis absurdo. */
  it("no pasa del techo por mucho que se pida", () => {
    expect(scaleForScreen(3840, 2160, 10)).toBeLessThanOrEqual(3.5);
  });

  it("un factor imposible se trata como 1", () => {
    const normal = scaleForScreen(1920, 1080);

    expect(scaleForScreen(1920, 1080, 0)).toBe(normal);
    expect(scaleForScreen(1920, 1080, Number.NaN)).toBe(normal);
    expect(scaleForScreen(1920, 1080, -2)).toBe(normal);
  });
});