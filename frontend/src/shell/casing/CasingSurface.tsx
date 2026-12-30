import { useId, type RefObject } from "react";
import { FULL } from "./measures";
import type { Screen } from "./plan";
import { arc, n, transportBounds, type CasingSize, type Silhouette } from "./silhouette";

/** Un degradado vertical, con un color por parada. */
function Fade({ id, stops, from, to }: { id: string; stops: [number, string][]; from?: number; to?: number }) {
  const fixed = from !== undefined && to !== undefined;
  return (
    <linearGradient id={id} x1="0" x2="0" y1={fixed ? n(from) : "0"} y2={fixed ? n(to) : "1"}
      gradientUnits={fixed ? "userSpaceOnUse" : undefined}>
      {stops.map(([offset, color]) => <stop key={offset} offset={offset} style={{ stopColor: color }} />)}
    </linearGradient>
  );
}

/** Cuadrado a la izquierda y con su curva a la derecha. */
function screenPath({ x, y, width, height, radius: r }: Screen): string {
  const [right, bottom] = [x + width, y + height];
  return `M${n(x)} ${n(y)} H${n(right - r)} ${arc(r, r, 1, right, y + r)} V${n(bottom - r)} ${arc(r, r, 1, right - r, bottom)} H${n(x)} Z`;
}

/** El dibujo de la carcasa. El orden de pintura está en `docs/CARCASA.md`. */
export default function CasingSurface({ size, parts, shaped, screen, outlineRef, transportClipId }: {
  size: CasingSize;
  parts: Silhouette;
  shaped: boolean;
  /** El marco negro del tamaño completo. */
  screen?: Screen;
  outlineRef: RefObject<SVGPathElement | null>;
  transportClipId: string;
}) {
  const u = size.unit;
  const uid = useId().replace(/:/g, "");
  const id = (name: string) => `cv-${name}-${uid}`;
  const url = (name: string) => `url(#${id(name)})`;
  const transport = transportBounds(size);
  /* Donde empieza la carcasa: a tamaño completo, bajo el menú. */
  const top = shaped ? 0 : (FULL.title + FULL.menu) * u;

  /* En la pequeña ya recorta `Casing`, y una sola vez: recortar dos veces
   * por el mismo canto endurece su suavizado y vuelven los dientes. */
  const within = shaped ? undefined : url("outline");

  /** Una pieza de cristal: el cuerpo, el reflejo ancho de arriba y el canto
   * de luz, que va por dentro. */
  const glass = (d: string, body: string, sheen: string, clip: string) => (
    <g clipPath={url(clip)}>
      <path d={d} fill={url(body)} />
      <path d={d} fill={url(sheen)} />
      <path d={d} fill="none" stroke={url("glow")} strokeWidth={n(9 * u)} filter={url("soft")} />
      <path d={d} fill="none" stroke={url("rim")} strokeWidth={n(2 * Math.max(1, 0.8 * u))} />
    </g>
  );
  const shadow = (d: string, wide: number) => (
    <path d={d} fill="none" stroke="var(--cv-plate-shadow)" strokeWidth={n(wide * u)} filter={url("shadow")} />
  );

  return (
    <svg
      className="shell-frame"
      width={size.width}
      height={size.height}
      viewBox={`0 0 ${n(size.width)} ${n(size.height)}`}
      aria-hidden="true"
    >
      <defs>
        {shaped && parts.transportSurface && (
          <clipPath id={transportClipId} clipPathUnits="userSpaceOnUse">
            <path d={parts.transportSurface}
              transform={`translate(${-transport.x} ${-transport.y})`} />
          </clipPath>
        )}
        <Fade id={id("plate")} from={top} to={size.height}
          stops={[[0, "var(--cv-shell-a)"], [0.45, "var(--cv-shell-b)"], [1, "var(--cv-shell-c)"]]} />
        <Fade id={id("base")} from={top} to={size.height}
          stops={[[0, "var(--cv-base-a)"], [1, "var(--cv-base-b)"]]} />
        <Fade id={id("bar")} stops={[[0, "var(--cv-chrome-a)"], [0.42, "var(--cv-chrome-b)"], [0.5, "var(--cv-chrome-c)"], [1, "var(--cv-chrome-d)"]]} />
        <Fade id={id("sheen")} from={top} to={top + 46 * u} stops={[[0, "var(--cv-sheen)"], [1, "var(--cv-clear)"]]} />
        <Fade id={id("none")} stops={[[0, "var(--cv-clear)"]]} />
        <Fade id={id("rim")} from={top} to={size.height}
          stops={[[0, "var(--cv-rim-top)"], [0.5, "var(--cv-rim-mid)"], [1, "var(--cv-rim-low)"]]} />
        <Fade id={id("glow")} from={top} to={size.height}
          stops={[[0, "var(--cv-rim-mid)"], [0.5, "var(--cv-clear)"], [1, "var(--cv-rim-mid)"]]} />
        <clipPath id={id("outline")}><path d={parts.outline} transform={shaped ? undefined : "translate(0.5 0.5)"} /></clipPath>
        <clipPath id={id("upper")}><path d={parts.upperPlate} /></clipPath>
        <clipPath id={id("pill")}><path d={parts.transportSurface} /></clipPath>
        <filter id={id("shadow")} x="-25%" y="-25%" width="150%" height="150%" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation={n((shaped ? 9 : 5) * u)} />
        </filter>
        <filter id={id("soft")} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation={n(3 * u)} />
        </filter>
      </defs>
      <g transform={shaped ? undefined : "translate(0.5 0.5)"}>
        <path
          className="shell-frame__base"
          ref={outlineRef}
          data-shell-outline="true"
          d={parts.outline}
          fill={url("base")}
        />
      </g>
      <g clipPath={within}>
        <path d={parts.outline} fill="none" stroke={url("glow")} strokeWidth={n(9 * u)} filter={url("soft")} />
        {parts.upperPlate && <>
          {shadow(parts.upperPlate, shaped ? 16 : 8)}
          {glass(parts.upperPlate, "plate", "sheen", "upper")}
        </>}
        {screen && (
          <path className="shell-frame__screen" d={screenPath(screen)} />
        )}
        {parts.transportSurface && <>
          {shadow(parts.transportSurface, 6)}
          {glass(parts.transportSurface, "bar", "none", "pill")}
          <path d={parts.transportSurface} fill="none" stroke="var(--cv-shell-line)" strokeWidth="1" />
        </>}
        {!shaped && parts.upperPlate && (
          <path d={parts.upperPlate} fill="none" stroke="var(--cv-shell-line)" strokeWidth="1" />
        )}
      </g>
      <path
        className="shell-frame__outline"
        d={parts.outline}
        fill="none"
        stroke="var(--cv-shell-edge)"
        strokeWidth="2"
        clipPath={within}
      />
    </svg>
  );
}
