/* El plano de la carcasa: dónde va cada hueco.
 *
 * Función pura. Entra el tamaño de la ventana y lo que hay abierto; sale
 * un rectángulo por hueco. Ningún componente ni hoja de estilo coloca
 * nada por su cuenta: para mover una zona se toca `measures.ts`, y para
 * cambiar qué depende de qué, este archivo. */

import type { WindowMode } from "../../types/window";
import { FULL, MIN, SHARED, SILHOUETTE } from "./measures";
import { transportBounds, type CasingSize } from "./silhouette";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Los huecos, en el orden en que se recorren con el tabulador. */
export const SLOTS = [
  "title",
  "windowButtons",
  "menu",
  "orb",
  "toolbar",
  "tiles",
  "rail",
  "stage",
  "side",
  "status",
  "transport",
  "brand",
] as const;

export type SlotName = (typeof SLOTS)[number];

export interface CasingPlan {
  /** Un hueco que no existe en este modo, o que está cerrado, no sale. */
  slots: Partial<Record<SlotName, Rect>>;
  /** Cuánto baja la primera pestaña del riel para quedar junto a su icono. */
  railInset: number;
  /** Alto de la fila de controles de la barra, y cuánto baja en ella el
   *  grupo del pomo: en la ventana pequeña la barra es más honda ahí. */
  transportRow: number;
  transportDrop: number;
}

export interface CasingRequest extends CasingSize {
  mode: WindowMode;
  /** Hay franja de estado o tira de fotos. */
  readout: boolean;
  /** El panel derecho está abierto. */
  side: boolean;
}

/** Un rectángulo colgado de los bordes de la ventana, en unidades. */
type Pins = { left?: number; right?: number; top?: number; bottom?: number; width?: number; height?: number };

function pinned({ width, height, unit }: CasingSize) {
  return ({ left, right, top, bottom, width: w, height: h }: Pins): Rect => {
    const wide = w !== undefined ? w * unit : width - ((left ?? 0) + (right ?? 0)) * unit;
    const tall = h !== undefined ? h * unit : height - ((top ?? 0) + (bottom ?? 0)) * unit;
    return {
      x: left !== undefined ? left * unit : width - (right ?? 0) * unit - wide,
      y: top !== undefined ? top * unit : height - (bottom ?? 0) * unit - tall,
      width: Math.max(0, wide),
      height: Math.max(0, tall),
    };
  };
}

export function planCasing(request: CasingRequest): CasingPlan {
  return request.mode === "min" ? planMin(request) : planFull(request);
}

/** Riel, centro, panel y estado: igual en los dos modos salvo las medidas. */
function planBody(
  request: CasingRequest,
  at: { left: number; top: number; rail: number; lip: number; transport: number; statusTuck: number },
) {
  const place = pinned(request);
  const { side, edge, readout, bodyGap } = SHARED;
  const stageLeft = at.left + SHARED.railLeft + at.rail + SHARED.stageGap;
  const bar = at.lip + at.transport;
  const foot = bar + bodyGap;

  return {
    rail: place({ left: at.left + SHARED.railLeft, width: at.rail, top: at.top, bottom: foot + readout }),
    stage: place({
      left: stageLeft,
      right: request.side ? side.width + side.right + side.gap : edge,
      top: at.top,
      bottom: request.readout ? foot + readout : foot,
    }),
    ...(request.side && {
      side: place({ right: side.right, width: side.width, top: at.top + side.top, bottom: foot + readout }),
    }),
    ...(request.readout && {
      status: place({ left: stageLeft, right: edge, bottom: bar - at.statusTuck, height: readout }),
    }),
  };
}

function planMin(request: CasingRequest): CasingPlan {
  const { unit } = request;
  const place = pinned(request);
  const wing = SILHOUETTE.wingOut;
  const { tiles, brand } = MIN;
  const tilesTop = SILHOUETTE.wingTop + tiles.lip;
  /* La barra la dibuja la silueta: el hueco es exactamente ese dibujo. */
  const bar = transportBounds(request);

  return {
    slots: {
      windowButtons: place({ ...MIN.windowButtons, ...SHARED.windowButtons }),
      orb: place({ left: wing + SHARED.orb.left, top: MIN.orbTop, width: SHARED.orb.size, height: SHARED.orb.size }),
      tiles: place({
        left: wing - tiles.size,
        top: tilesTop,
        width: tiles.size,
        height: tiles.count * SHARED.tabPitch - (SHARED.tabPitch - tiles.size),
      }),
      ...planBody(request, {
        left: wing,
        top: MIN.bodyTop,
        rail: MIN.rail,
        lip: MIN.lip,
        transport: MIN.transport,
        statusTuck: MIN.statusTuck,
      }),
      transport: { x: bar.x, y: bar.y, width: bar.width, height: bar.height },
      brand: place({
        left: wing + SHARED.railLeft + (MIN.rail - brand.width) / 2,
        ...brand,
      }),
    },
    railInset: (tilesTop - MIN.bodyTop - (SHARED.tabPitch - tiles.size) / 2) * unit,
    transportRow: bar.thinHeight,
    transportDrop: (bar.height - bar.thinHeight) / 2,
  };
}

function planFull(request: CasingRequest): CasingPlan {
  const place = pinned(request);
  const { orb, toolbar } = SHARED;
  const bands = FULL.title + FULL.menu;
  const buttons = SHARED.windowButtons;

  return {
    slots: {
      title: place({ left: 0, right: 0, top: 0, height: FULL.title }),
      windowButtons: place({
        ...buttons,
        right: FULL.windowButtonsRight,
        top: (FULL.title - buttons.height) / 2,
      }),
      menu: place({ left: 0, right: 0, top: FULL.title, height: FULL.menu }),
      orb: place({ left: orb.left, top: bands + FULL.orbTop, width: orb.size, height: orb.size }),
      toolbar: place({
        left: orb.left + orb.size + toolbar.gap,
        right: SHARED.edge,
        top: bands + toolbar.top,
        height: toolbar.height,
      }),
      ...planBody(request, {
        left: 0,
        top: bands + SHARED.orbRow,
        rail: FULL.rail,
        lip: FULL.lip,
        transport: FULL.transport,
        statusTuck: 0,
      }),
      transport: place({ left: 0, right: 0, bottom: FULL.lip, height: FULL.transport }),
    },
    railInset: 0,
    transportRow: FULL.transport * request.unit,
    transportDrop: 0,
  };
}
