import { describe, expect, it } from "vitest";

import { clampFraction, fractionAt, VOLUME_STEP } from "./track";

/* La aritmética de las dos barras del pie. Es poca, pero tiene el caso
 * que de verdad muerde: una barra que todavía no se ha medido tiene ancho
 * cero, y dividir por él daría `Infinity` — es decir, un salto al final
 * del vídeo por haber pulsado antes de que el chasis se asiente. */

function track(left: number, width: number) {
  return { getBoundingClientRect: () => ({ left, width }) };
}

describe("fractionAt", () => {
  it("mide sobre la caja del control, no sobre la ventana", () => {
    /* La barra empieza en 200: pulsar en 250 es la mitad de 100 de ancho,
     * no "250 de algo". Es el error que hace que el chasis desplazado dé
     * saltos a donde no se ha pulsado. */
    expect(fractionAt({ clientX: 250, currentTarget: track(200, 100) })).toBeCloseTo(0.5);
  });

  it("recorta fuera de la barra", () => {
    expect(fractionAt({ clientX: 40, currentTarget: track(200, 100) })).toBe(0);
    expect(fractionAt({ clientX: 900, currentTarget: track(200, 100) })).toBe(1);
  });

  it("sin ancho no inventa una fracción", () => {
    expect(fractionAt({ clientX: 250, currentTarget: track(0, 0) })).toBeNull();
  });
});

describe("clampFraction", () => {
  it("deja pasar lo que está dentro", () => {
    expect(clampFraction(0.25)).toBe(0.25);
  });

  it("recorta los extremos", () => {
    expect(clampFraction(-3)).toBe(0);
    expect(clampFraction(3)).toBe(1);
  });
});

describe("VOLUME_STEP", () => {
  /* Veinte pasos de extremo a extremo. Si alguien lo cambia, que sea
   * mirando este número y no de refilón. */
  it("recorre el mando entero en 20 pasos", () => {
    expect(Math.round(1 / VOLUME_STEP)).toBe(20);
  });
});
