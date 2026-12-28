import { useId, type RefObject } from "react";
import { n, transportBounds, type ShellMetrics, type ShellPaths } from "./geometry";

/** Orden de pintura documentado en SHELLFRAME_PLAN.md. Sin mediciones ni IPC. */
export default function ShellSurface({ frame, parts, shaped, outlineRef, transportClipId }: {
  frame: ShellMetrics;
  parts: ShellPaths;
  shaped: boolean;
  outlineRef: RefObject<SVGPathElement | null>;
  transportClipId: string;
}) {
  const u = frame.geo["--cv-u"];
  const uid = useId().replace(/:/g, "");
  const gradTop = `cv-top-${uid}`;
  const gradBase = `cv-base-${uid}`;
  const gradPill = `cv-transportSurface-${uid}`;
  const clipId = `cv-clip-${uid}`;
  const shadowId = `cv-shadow-${uid}`;
  const transport = transportBounds(frame);
  return (
    <svg
      className="shell-frame"
      width={frame.w}
      height={frame.h}
      viewBox={`0 0 ${n(frame.w)} ${n(frame.h)}`}
      aria-hidden="true"
    >
      <defs>
        {shaped && parts.transportSurface && (
          <clipPath id={transportClipId} clipPathUnits="userSpaceOnUse">
            <path d={parts.transportSurface}
              transform={`translate(${-transport.x} ${-transport.y})`} />
          </clipPath>
        )}
        <linearGradient id={gradTop} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--cv-shell-a)" />
          <stop offset="1" stopColor="var(--cv-shell-b)" />
        </linearGradient>
        <linearGradient id={gradBase} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--cv-base-a)" />
          <stop offset="1" stopColor="var(--cv-base-b)" />
        </linearGradient>
        <linearGradient id={gradPill} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--cv-chrome-a)" />
          <stop offset="1" stopColor="var(--cv-chrome-b)" />
        </linearGradient>
        <clipPath id={clipId}>
          <path
            d={parts.outline}
            transform={shaped ? undefined : "translate(0.5 0.5)"}
          />
        </clipPath>
        <filter
          id={shadowId}
          x="-25%"
          y="-25%"
          width="150%"
          height="150%"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation={n(9 * u)} />
        </filter>
      </defs>
      <g transform={shaped ? undefined : "translate(0.5 0.5)"}>
        <path
          className="shell-frame__base"
          ref={outlineRef}
          data-shell-outline="true"
          d={parts.outline}
          fill={`url(#${shaped ? gradBase : gradTop})`}
          stroke={shaped ? undefined : "var(--cv-shell-edge)"}
          strokeWidth={shaped ? undefined : "1"}
        />
      </g>
      <g clipPath={`url(#${clipId})`}>
        <g transform={shaped ? undefined : "translate(0.5 0.5)"}>
          {parts.upperPlate ? (
            <>
              <path
                className="shell-frame__upper-shadow"
                d={parts.upperPlate}
                fill="none"
                stroke="var(--cv-plate-shadow)"
                strokeWidth={n(34 * u)}
                filter={`url(#${shadowId})`}
              />
              <path className="shell-frame__upper-plate" d={parts.upperPlate} fill={`url(#${gradTop})`} />
            </>
          ) : null}
          {parts.transportSurface ? (
            <>
              <path
                className="shell-frame__transport-shadow"
                d={parts.transportSurface}
                fill="none"
                stroke="var(--cv-plate-shadow)"
                strokeWidth={n(10 * u)}
                filter={`url(#${shadowId})`}
              />
              <path
                className="shell-frame__transport-surface"
                d={parts.transportSurface}
                fill={`url(#${gradPill})`}
                stroke="var(--cv-shell-edge)"
                strokeWidth="1"
              />
            </>
          ) : null}
        </g>
        <g transform={shaped ? "translate(0 1)" : "translate(0.5 1.5)"}>
          <path
            className="shell-frame__top-rim"
            d={parts.topRim}
            fill="none"
            stroke="var(--cv-shell-rim)"
            strokeWidth="1"
            strokeLinecap="round"
          />
        </g>
      </g>
      {shaped ? (
        <path
          className="shell-frame__outline"
          d={parts.outlineEdge}
          fill="none"
          stroke="var(--cv-shell-edge)"
          strokeWidth="2"
          clipPath={`url(#${clipId})`}
        />
      ) : (
        <g transform="translate(0.5 0.5)">
          <path
            className="shell-frame__outline"
            d={parts.outline}
            fill="none"
            stroke="var(--cv-shell-edge)"
            strokeWidth="1"
          />
        </g>
      )}
    </svg>

  );
}
