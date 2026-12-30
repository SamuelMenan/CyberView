/* El plano de la carcasa: dónde va cada hueco.
 *
 * Función pura. Entra el tamaño de la ventana y lo que hay abierto; sale
 * un rectángulo por hueco. Ningún componente ni hoja de estilo coloca
 * nada por su cuenta: para mover una zona se toca `measures.ts`, y para
 * cambiar qué depende de qué, este archivo. */

import type { WindowMode } from "../../types/window";
import { FULL, MIN, PLATES, PROFILE, SHARED, SILHOUETTE } from "./measures";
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
  "search",
  "tiles",
  "rail",
  "stage",
  "side",
  "status",
  "transport",
  "brand",
] as const;

export type SlotName = (typeof SLOTS)[number];

/** `radius` es el de sus esquinas derechas: redondas con el panel, y
 * cuadradas cuando el centro llega hasta ellas. */
export type Screen = Rect & { radius: number };

export interface CasingPlan {
  /** Un hueco que no existe en este modo, o que está cerrado, no sale. */
  slots: Partial<Record<SlotName, Rect>>;
  /** El marco negro que rodea centro, panel y estado; solo a tamaño completo. */
  screen?: Screen;
  /** Cuánto baja la primera pestaña del riel para quedar junto a su icono. */
  railInset: number;
  /** Alto de la fila de controles de la barra, y cuánto baja en ella el
   *  grupo del pomo: en la ventana pequeña la barra es más honda ahí. */
  transportRow: number;
  transportDrop: number;
  /** Lo mismo cuando encima va la fila del tiempo. */
  playDrop: number;
  /** Alto de la fila del tiempo, encima de los mandos. */
  seekRow: number;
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

/** Riel, centro, panel y estado: igual en los dos modos salvo las medidas.
 * Con `joined` los tres últimos comparten marco y acaban a la vez. */
function planBody(
  request: CasingRequest,
  at: { left: number; right: number; top: number; rail: number; lip: number; transport: number; joined: boolean },
) {
  const place = pinned(request);
  const { side, gap } = SHARED;
  /* Con marco común, lo de dentro va a `pad` de él y a 2 entre sí. */
  const pad = at.joined ? FULL.screen.pad : 0;
  const between = at.joined ? 2 : gap;
  const right = at.right + pad;
  const stageLeft = at.left + at.rail + gap + pad;
  const foot = at.lip + at.transport + gap + pad;
  const raised = foot + SHARED.readout + (at.joined ? 0 : gap);

  return {
    rail: place({ left: at.left, width: at.rail, top: at.top - pad, bottom: raised }),
    stage: place({
      left: stageLeft,
      right: request.side ? right + side + between : right,
      top: at.top,
      bottom: request.readout ? raised : foot,
    }),
    ...(request.side && {
      side: place({
        right, width: side, top: at.top,
        bottom: request.readout ? raised : foot,
      }),
    }),
    ...(request.readout && {
      status: place({ left: stageLeft, right, bottom: foot, height: SHARED.readout - (at.joined ? 2 : 0) }),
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
      orb: place({ left: wing + SHARED.orb.ring, top: MIN.orbTop, width: SHARED.orb.size, height: SHARED.orb.size }),
      tiles: place({
        left: wing - tiles.size,
        top: tilesTop,
        width: tiles.size,
        height: tiles.count * SHARED.tabPitch - (SHARED.tabPitch - tiles.size),
      }),
      ...planBody(request, {
        left: wing + SHARED.gap,
        right: SHARED.gap,
        top: MIN.bodyTop,
        rail: MIN.rail,
        lip: MIN.lip,
        transport: MIN.transport,
        joined: false,
      }),
      transport: { x: bar.x, y: bar.y, width: bar.width, height: bar.height },
      search: place(MIN.search),
      brand: place({
        ...brand,
        left: wing + (PROFILE.sweepOffsetX + PROFILE.plateFootX - brand.width) / 2,
        top: (PROFILE.sweepTopY + SILHOUETTE.plateY - PROFILE.sweepOffsetY - brand.height) / 2,
      }),
    },
    railInset: (tilesTop - MIN.bodyTop - (SHARED.tabPitch - tiles.size) / 2) * unit,
    transportRow: bar.thinHeight,
    transportDrop: (bar.height - bar.thinHeight) / 2,
    playDrop: (bar.height + (MIN.seekRow - 1) * unit - bar.thinHeight) / 2,
    seekRow: MIN.seekRow * unit,
  };
}

function planFull(request: CasingRequest): CasingPlan {
  const place = pinned(request);
  const { orb, toolbar, gap } = SHARED;
  const bands = FULL.title + FULL.menu;
  const buttons = SHARED.windowButtons;
  const { pad } = FULL.screen;
  /* La placa asoma un poco dentro de la ventana: el aire se cuenta desde ella. */
  const outer = PLATES.margin + gap;
  const body = planBody(request, {
    left: outer,
    right: outer,
    top: bands + FULL.orbRow,
    rail: FULL.rail,
    lip: FULL.lip,
    transport: FULL.transport,
    joined: true,
  });
  const screenLeft = outer + FULL.rail + gap;
  const playDrop = (FULL.transport - PLATES.thin + PLATES.seekRow - 6) / 2 * request.unit;
  const railFoot = FULL.lip + FULL.transport + gap + pad + SHARED.readout;

  return {
    slots: {
      title: place({ left: 0, right: 0, top: 0, height: FULL.title }),
      windowButtons: place({
        ...buttons,
        right: FULL.windowButtonsRight,
        top: (FULL.title - buttons.height) / 2,
      }),
      menu: place({ left: 0, right: 0, top: FULL.title, height: FULL.menu }),
      orb: place({ left: outer, top: bands + FULL.orbTop, width: orb.size, height: orb.size }),
      toolbar: place({
        left: outer + orb.size + toolbar.gap,
        right: PLATES.shoulderFrom,
        top: bands + FULL.toolbarTop,
        height: toolbar.height,
      }),
      search: place({ ...FULL.search, top: bands + FULL.search.top }),
      ...body,
      transport: place({ left: screenLeft, right: outer, bottom: FULL.lip, height: FULL.transport }),
      brand: place({
        ...FULL.brand,
        left: (screenLeft - PLATES.footGap + PLATES.margin - FULL.brand.width) / 2,
        bottom: (railFoot - PLATES.sweepGap + PLATES.margin - FULL.brand.height) / 2,
      }),
    },
    screen: {
      ...place({
        left: screenLeft,
        right: outer,
        top: bands + FULL.orbRow - pad,
        bottom: FULL.lip + FULL.transport + gap,
      }),
      radius: request.side ? FULL.screen.radius * request.unit : 0,
    },
    railInset: 0,
    transportRow: PLATES.thin * request.unit,
    transportDrop: playDrop,
    playDrop,
    seekRow: PLATES.seekRow * request.unit,
  };
}
