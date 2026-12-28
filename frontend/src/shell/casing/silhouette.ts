/* La silueta: el toque de la aplicación, y lo último que se toca.
 *
 * Las fórmulas son las de siempre. `silhouette.test.ts` fija el resultado
 * exacto a cinco escalas: si falla, lo que sobra es el cambio, no el test. */

import { MIN, PROFILE, SHARED, SILHOUETTE } from "./measures";

/** Tamaño de la ventana en píxeles CSS y lo que vale una unidad de diseño. */
export interface CasingSize {
  width: number;
  height: number;
  unit: number;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

export function n(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function arc(rx: number, ry: number, sweep: 0 | 1, x: number, y: number) {
  return `A${n(rx)} ${n(ry)} 0 0 ${sweep} ${n(x)} ${n(y)}`;
}

function cubic(
  c1x: number, c1y: number,
  c2x: number, c2y: number,
  x: number, y: number,
) {
  return `C${n(c1x)} ${n(c1y)} ${n(c2x)} ${n(c2y)} ${n(x)} ${n(y)}`;
}

export type Silhouette = {
  outline: string;
  outlineEdge: string;
  upperPlate: string;
  topRim: string;
  transportSurface: string;
};

/** Bounds of the transport, from the same profile used to paint its surface. */
export function transportBounds({ width: w, height: h, unit: u }: CasingSize) {
  const x0 = SILHOUETTE.wingOut * u;
  const x = clamp(x0 + PROFILE.pillLeft * u, x0, w);
  const right = clamp(x0 + PROFILE.pillRight * u, x0, w);
  const y = clamp(PROFILE.pillTop * u, 0, h);
  const flat = clamp(SILHOUETTE.plateY * u, 0, h) - PROFILE.pillGap * u;
  const deep = clamp(PROFILE.bottomDeep * u, 0, h) - PROFILE.pillGap * u;
  return { x, y, width: right - x, height: deep - y, thinHeight: flat - y };
}

export function rectSilhouette({ width: w, height: h }: CasingSize): Silhouette {
  if (w <= 0 || h <= 0) return { outline: "", outlineEdge: "", upperPlate: "", topRim: "", transportSurface: "" };

  const right = w - 1;
  const bottom = h - 1;

  return {
    outline: `M0 0 H${n(right)} V${n(bottom)} H0 Z`,
    outlineEdge: "",
    upperPlate: "",
    topRim: "",
    transportSurface: "",
  };
}

export function skinSilhouette({ width: w, height: h, unit: u }: CasingSize): Silhouette {
  const empty = { outline: "", outlineEdge: "", upperPlate: "", topRim: "", transportSurface: "" };
  if (w <= 0 || h <= 0 || u <= 0) return empty;

  const W = w;
  const H = h;

  const x0 = SILHOUETTE.wingOut * u;
  const rTl = SILHOUETTE.radiusTopLeft * u;
  const rTr = SILHOUETTE.radius * u;
  const rBr = SILHOUETTE.radiusChrome * u;
  const scoop = SILHOUETTE.scoop * u;

  const blendB = PROFILE.wingBlendBottom * u;
  const blendT = PROFILE.wingBlendTop * u;
  const wingTop = clamp(SILHOUETTE.wingTop * u, rTl + blendT, H);
  const wingBottom = clamp(
    SILHOUETTE.wingBottom * u,
    wingTop + blendT + blendB,
    H - blendB,
  );

  const scoopFrom = clamp(x0 + PROFILE.scoopFrom * u, x0 + rTl, W - rTr);
  const rampFrom = clamp(W - PROFILE.rampFromRight * u, scoopFrom, W - rTr);
  const rampTo = clamp(W - PROFILE.rampToRight * u, rampFrom, W - rTr);

  // Un cuarto de círculo concéntrico con el orbe: mover el orbe en
  // `measures.ts` mueve la esquina con él.
  const cornerX = x0 + (SHARED.orb.left + SHARED.orb.size / 2) * u;
  const cornerY = (MIN.orbTop + SHARED.orb.size / 2) * u;
  const topY = scoop * 0.55;
  const cornerRadius = Math.max(0, cornerY - topY);
  const cornerLeft = cornerX - cornerRadius;

  // Compartido por base, placa superior y filo.
  const topEdge = [
    cubic(
      cornerX + (scoopFrom - cornerX) * 0.3, topY,
      cornerX + (scoopFrom - cornerX) * 0.6, scoop,
      scoopFrom, scoop,
    ),
    `L${n(rampFrom)} ${n(scoop)}`,
    cubic(rampFrom + (rampTo - rampFrom) * 0.4, scoop, rampTo - (rampTo - rampFrom) * 0.3, 0, rampTo, 0),
    `L${n(W - rTr)} 0`,
  ].join("");

  const leftEdgeLower = [
    cubic(x0, wingBottom, 0, wingBottom, 0, wingBottom - blendB),
    `L0 ${n(wingTop + blendT)}`,
  ];
  const leftEdgeJoin = cubic(0, wingTop, cornerLeft, wingTop, cornerLeft, cornerY);
  const leftTransition = arc(cornerRadius, cornerRadius, 1, cornerX, topY);
  const leftEdgeUpper = [
    ...leftEdgeLower,
    leftEdgeJoin,
    leftTransition,
  ];
  const leftEdge = leftEdgeUpper.join("");
  const leftEdgeStroke = [
    ...leftEdgeLower,
    `M${n(cornerX)} ${n(topY)}`,
  ].join("");

  const bx = (du: number) => clamp(x0 + du * u, x0, W);
  const by = (du: number) => clamp(du * u, 0, H);

  // La altura compartida con el layout tiene una sola fuente.
  const flat = clamp(SILHOUETTE.plateY * u, 0, H);
  const deep = by(PROFILE.bottomDeep);

  // El transporte deriva este mismo canto con un desplazamiento vertical.
  const taperRun = (drop: number) => {
    const f = flat - drop;
    const d = deep - drop;
    return [
      `L${n(bx(PROFILE.taperTo))} ${n(f)}`,
      cubic(
        bx(PROFILE.taperTo - (PROFILE.taperTo - PROFILE.deepTo) * 0.45), f,
        bx(PROFILE.deepTo + (PROFILE.taperTo - PROFILE.deepTo) * 0.45), d,
        bx(PROFILE.deepTo), d,
      ),
    ].join("");
  };

  const sweepTop = clamp(by(PROFILE.sweepTopY), wingBottom + blendB, flat);

  const sweep = () => {
    const top = sweepTop;
    const innerX = x0 + PROFILE.sweepOffsetX * u;
    const innerY = flat - PROFILE.sweepOffsetY * u;

    return [
      
      `L${n(innerX + 11 * u)} ${n(innerY)}`,
      
      arc(11 * u, 11 * u, 1, innerX, innerY - 11 * u),
      
      `L${n(innerX)} ${n(top)}`,
      // Match the base corner to the rounded upper plate.
      `L${n(x0 + 11 * u)} ${n(top)}`,
      arc(11 * u, 11 * u, 1, x0, top - 11 * u),
      `L${n(x0)} ${n(wingBottom + blendB)}`,
      `L${n(x0)} ${n(wingBottom + blendB)}`,
    ].join("");
  };

  // El pie exterior baja en L: deja sitio al extremo izquierdo del transporte.
  // Este mismo contorno se dibuja y se envía a SetWindowRgn.
  const footX = bx(PROFILE.plateFootX);
  const ledgeY = flat - PROFILE.sweepOffsetY * u;
  const footRadius = Math.min(11 * u, Math.max(0, (deep - ledgeY) / 2));
  // Both plates meet at the same rounded foot, without an exposed dark wedge.
  const footCorner = [
    `L${n(footX + footRadius)} ${n(deep)}`,
    arc(footRadius, footRadius, 1, footX, deep - footRadius),
  ].join("");

  const outlineParts = [
    `M${n(cornerX)} ${n(topY)}`,
    topEdge,
    arc(rTr, rTr, 1, W, rTr),
    `L${n(W)} ${n(flat - rBr)}`,
    arc(rBr, rBr, 1, W - rBr, flat),
    taperRun(0),
    footCorner,
    `L${n(footX)} ${n(ledgeY + footRadius)}`,
    arc(footRadius, footRadius, 0, footX - footRadius, ledgeY),
    sweep(),
  ];
  const outline = [...outlineParts, leftEdge, "Z"].join("");
  const outlineEdge = [...outlineParts, leftEdgeStroke].join("");

  const upperPlate = [
    `M${n(cornerX)} ${n(topY)}`,
    topEdge,
    arc(rTr, rTr, 1, W, rTr),
    `L${n(W)} ${n(flat - rBr)}`,
    arc(rBr, rBr, 1, W - rBr, flat),
    taperRun(0),
    footCorner,
    `L${n(footX)} ${n(sweepTop + rBr)}`,
    arc(rBr, rBr, 0, footX - rBr, sweepTop),
    `L${n(x0 + 11 * u)} ${n(sweepTop)}`,
    arc(11 * u, 11 * u, 1, x0, sweepTop - 11 * u),
    `L${n(x0)} ${n(wingBottom + blendB)}`,
    leftEdge,
    "Z",
  ].join("");

  const pillGap = PROFILE.pillGap * u;
  const cap = PROFILE.pillCap * u;
  const transport = transportBounds({ width: w, height: h, unit: u });
  const pl = transport.x;
  const pr = pl + transport.width;
  const pt = transport.y;
  const pbFlat = pt + transport.thinHeight;
  const pbDeep = pt + transport.height;

  const transportSurface =
    pr - pl < 4 * cap || pbFlat - pt < 2 * cap
      ? ""
      : [
          `M${n(pl + cap)} ${n(pt)}`,
          `L${n(pr - cap)} ${n(pt)}`,
          arc(cap, cap, 1, pr, pt + cap),
          `L${n(pr)} ${n(pbFlat - cap)}`,
          arc(cap, cap, 1, pr - cap, pbFlat),
          taperRun(pillGap),
          `L${n(pl + cap)} ${n(pbDeep)}`,
          arc(cap, cap, 1, pl, pbDeep - cap),
          `L${n(pl)} ${n(pt + cap)}`,
          arc(cap, cap, 1, pl + cap, pt),
          "Z",
        ].join("");

  const topRim = [
    `M${n(cornerX)} ${n(topY)}`,
    topEdge,
    arc(rTr, rTr, 1, W, rTr),
  ].join("");

  return { outline, outlineEdge, upperPlate, topRim, transportSurface };
}
