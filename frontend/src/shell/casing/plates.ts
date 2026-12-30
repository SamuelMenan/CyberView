/* Las placas del tamaño completo.
 *
 * La ventana es un rectángulo, pero el aparato de dentro no: la placa
 * superior sube en un hombro bajo el buscador, deja al descubierto el
 * rincón del logo y la barra se estrecha hacia la derecha. Es el mismo
 * lenguaje que la silueta de la ventana pequeña, y aquí no recorta nada. */

import { FULL, PLATES } from "./measures";
import type { CasingPlan } from "./plan";
import { arc, clamp, cubic, n, rectSilhouette, type CasingSize, type Silhouette } from "./silhouette";

export function platedSilhouette(size: CasingSize, plan: CasingPlan): Silhouette {
  const { width: W, height: H, unit: u } = size;
  const flat = rectSilhouette(size);
  const { rail, transport } = plan.slots;
  if (!rail || !transport || W < 420 * u || H < 240 * u) return flat;

  const m = PLATES.margin * u;
  const r = PLATES.radius * u;
  const bands = (FULL.title + FULL.menu) * u;
  const left = m, right = W - m, bottom = H - m;
  const edge = bands + PLATES.edge * u;
  const shoulder = bands + PLATES.shoulder * u;
  const from = clamp(W - PLATES.shoulderFrom * u, left + r, right - r);
  const to = clamp(W - PLATES.shoulderTo * u, from, right - r);
  const foot = transport.x - PLATES.footGap * u;
  const sweep = rail.y + rail.height + PLATES.sweepGap * u;

  const top = [
    `M${n(left)} ${n(edge + r)}`,
    arc(r, r, 1, left + r, edge),
    `L${n(from)} ${n(edge)}`,
    cubic(from + (to - from) * 0.5, edge, to - (to - from) * 0.5, shoulder, to, shoulder),
    `L${n(right - r)} ${n(shoulder)}`,
    arc(r, r, 1, right, shoulder + r),
  ].join("");

  const upperPlate = [
    top,
    `L${n(right)} ${n(bottom - r)}`,
    arc(r, r, 1, right - r, bottom),
    `L${n(foot + r)} ${n(bottom)}`,
    arc(r, r, 1, foot, bottom - r),
    `L${n(foot)} ${n(sweep + r)}`,
    arc(r, r, 0, foot - r, sweep),
    `L${n(left + r)} ${n(sweep)}`,
    arc(r, r, 1, left, sweep - r),
    "Z",
  ].join("");

  const { x, y, width, height } = transport;
  const cap = PLATES.cap * u;
  const thin = y + PLATES.thin * u;
  const deep = y + height;
  const taperTo = clamp(x + PLATES.taperTo * u, x + cap, x + width - cap);
  const deepTo = clamp(x + PLATES.deepTo * u, x + cap, taperTo);
  const bend = (taperTo - deepTo) * 0.5;
  const transportSurface = [
    `M${n(x + cap)} ${n(y)}`,
    `L${n(x + width - cap)} ${n(y)}`,
    arc(cap, cap, 1, x + width, y + cap),
    `L${n(x + width)} ${n(thin - cap)}`,
    arc(cap, cap, 1, x + width - cap, thin),
    `L${n(taperTo)} ${n(thin)}`,
    cubic(taperTo - bend, thin, deepTo + bend, deep, deepTo, deep),
    `L${n(x + cap)} ${n(deep)}`,
    arc(cap, cap, 1, x, deep - cap),
    `L${n(x)} ${n(y + cap)}`,
    arc(cap, cap, 1, x + cap, y),
    "Z",
  ].join("");

  return { ...flat, upperPlate, topRim: top, transportSurface };
}
