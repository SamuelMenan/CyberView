import { useId, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import type { WindowMode } from "../hooks/useWindowMode";
import ShellSurface from "./shell-frame/ShellSurface";
import { rectPaths, shellPaths, transportBounds } from "./shell-frame/geometry";
import { useShellMetrics } from "./shell-frame/useShellMetrics";
import { useShellRegion } from "./shell-frame/useShellRegion";
import "./ShellFrame.css";

/** Compone medición, geometría, pintura y región. El contenido lo coloca Shell. */
export default function ShellFrame({
  children, className, mode = "min", fullscreen = false,
}: {
  children?: ReactNode;
  className?: string;
  mode?: WindowMode;
  fullscreen?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const outline = useRef<SVGPathElement>(null);
  const frame = useShellMetrics(container);
  const shaped = mode === "min";
  const transportClipId = `cv-transport-clip-${useId().replace(/:/g, "")}`;
  const transport = frame && shaped ? transportBounds(frame) : null;
  const parts = useMemo(
    () => frame === null ? null : shaped ? shellPaths(frame) : rectPaths(frame),
    [frame, shaped],
  );
  useShellRegion(outline, parts, shaped && !fullscreen, frame?.dpr ?? 1);

  return (
    <div ref={container} className={className ? `shell ${className}` : "shell"}
      style={{
        clipPath: shaped && !fullscreen && parts
          ? `path('${parts.outline}')`
          : undefined,
        "--body-transport-x": transport ? `${transport.x}px` : undefined,
        "--body-transport-y": transport ? `${transport.y}px` : undefined,
        "--body-transport-width": transport ? `${transport.width}px` : undefined,
        "--body-transport-height": transport ? `${transport.height}px` : undefined,
        "--body-transport-thin-height": transport ? `${transport.thinHeight}px` : undefined,
        "--body-transport-clip": transport ? `url(#${transportClipId})` : undefined,
      } as CSSProperties}
      data-mode={mode} data-fullscreen={fullscreen ? "" : undefined}>
      {frame && parts && (
        <ShellSurface frame={frame} parts={parts} shaped={shaped} outlineRef={outline}
          transportClipId={transportClipId} />
      )}
      {children}
    </div>
  );
}
