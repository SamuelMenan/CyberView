/* Los controles de imagen: cómo se ve, no cómo queda el archivo. */

export interface Picture {
  brightness: number;
  contrast: number;
  saturation: number;
  /** En fracción de media vuelta. */
  hue: number;
}

/** Todos van de −1 a 1 y el 0 es como vino. */
export const NEUTRAL: Picture = { brightness: 0, contrast: 0, saturation: 0, hue: 0 };

export const isNeutral = (picture: Picture): boolean => Object.values(picture).every((value) => value === 0);

/** El filtro de CSS, o `undefined`: un filtro neutro también cuesta. */
export function filterOf({ brightness, contrast, saturation, hue }: Picture): string | undefined {
  const parts = [
    brightness !== 0 && `brightness(${(1 + brightness * 0.6).toFixed(2)})`,
    contrast !== 0 && `contrast(${(1 + contrast * 0.6).toFixed(2)})`,
    saturation !== 0 && `saturate(${(1 + saturation).toFixed(2)})`,
    hue !== 0 && `hue-rotate(${Math.round(hue * 180)}deg)`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : undefined;
}
