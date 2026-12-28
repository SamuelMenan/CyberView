import { useId, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import type { WindowMode } from "../../types/window";
import CasingSurface from "./CasingSurface";
import { SHARED } from "./measures";
import { planCasing, SLOTS, type CasingPlan, type SlotName } from "./plan";
import { rectSilhouette, skinSilhouette, transportBounds } from "./silhouette";
import { useCasingSize } from "./useCasingSize";
import { useWindowRegion } from "./useWindowRegion";
import "./Casing.css";

/* Qué hueco pinta por encima de cuál. Solo importa donde dos se tocan y
 * para que los menús queden sobre el centro. */
const LAYER: Record<SlotName, number> = {
  tiles: 1, rail: 1, stage: 1, side: 1, status: 1, transport: 1,
  title: 2, brand: 2, windowButtons: 3, toolbar: 3, orb: 4, menu: 5,
};
/** Por encima de toda la carcasa. */
const FULLSCREEN_LAYER = 50;

/** Lo poco que un hueco le cuenta a su contenido, además de su tamaño. */
function hints(name: SlotName, plan: CasingPlan, unit: number): Record<string, string> {
  if (name === "rail") return { "--slot-inset": `${plan.railInset}px` };
  if (name === "transport") return { "--slot-row": `${plan.transportRow}px`, "--slot-drop": `${plan.transportDrop}px` };
  if (name === "toolbar") return { "--slot-side": `${SHARED.side.width * unit}px` };
  return {};
}

/**
 * La carcasa entera, como una sola pieza.
 *
 * Dibuja la silueta, recorta la ventana con ella y reparte el espacio en
 * huecos. El contenido entra por `contents`: cada pieza llena su hueco y
 * no sabe dónde está ni en qué modo. Los dos modos comparten los mismos
 * elementos, así que cambiar de uno a otro no corta un vídeo.
 */
export default function Casing({ mode, fullscreen, readout, side, contents, onBackdropDoubleClick, children }: {
  mode: WindowMode;
  /** El centro ocupa el monitor; el resto queda debajo, inerte. */
  fullscreen: boolean;
  /** Se ve la franja de estado o la tira de fotos. */
  readout: boolean;
  /** El panel derecho está abierto. */
  side: boolean;
  contents: Partial<Record<SlotName, ReactNode>>;
  onBackdropDoubleClick?: () => void;
  children?: ReactNode;
}) {
  const container = useRef<HTMLDivElement>(null);
  const outline = useRef<SVGPathElement>(null);
  const transportClip = `cv-transport-${useId().replace(/:/g, "")}`;
  const size = useCasingSize(container);
  const { width, height, unit, dpr } = size;
  const shaped = mode === "min";

  const parts = useMemo(
    () => (shaped ? skinSilhouette : rectSilhouette)({ width, height, unit }),
    [shaped, width, height, unit],
  );
  const plan = useMemo(
    () => planCasing({ mode, width, height, unit, readout, side }),
    [mode, width, height, unit, readout, side],
  );
  const cut = shaped && !fullscreen ? parts.outline : "";
  useWindowRegion(outline, cut, dpr);

  return (
    <div ref={container} className={`shell${readout ? " has-readout" : ""}`}
      style={{ clipPath: cut ? `path('${cut}')` : undefined, ...legacy(shaped, size, transportClip) } as CSSProperties}
      data-mode={mode} data-fullscreen={fullscreen ? "" : undefined}>
      <CasingSurface size={size} parts={parts} shaped={shaped} outlineRef={outline} transportClipId={transportClip} />
      <div className="casing-drag" data-tauri-drag-region onDoubleClick={onBackdropDoubleClick} />
      {SLOTS.map((name) => {
        const at = plan.slots[name];
        const content = contents[name];
        if (!at || content === undefined) return null;
        const covering = fullscreen && name === "stage";
        return (
          <div key={name} className="slot" data-slot={name} inert={fullscreen && !covering}
            style={{
              ...(covering
                ? { position: "fixed", inset: 0, zIndex: FULLSCREEN_LAYER }
                : { left: at.x, top: at.y, width: at.width, height: at.height, zIndex: LAYER[name] }),
              clipPath: shaped && name === "transport" ? `url(#${transportClip})` : undefined,
              ...hints(name, plan, unit),
            }}>
            {content}
          </div>
        );
      })}
      {children}
    </div>
  );
}

/* Mientras dure el traslado: las variables que aún lee `ShellBody.css`. */
function legacy(shaped: boolean, size: Parameters<typeof transportBounds>[0], clip: string) {
  if (!shaped) return {};
  const bar = transportBounds(size);
  return {
    "--body-transport-x": `${bar.x}px`,
    "--body-transport-y": `${bar.y}px`,
    "--body-transport-width": `${bar.width}px`,
    "--body-transport-height": `${bar.height}px`,
    "--body-transport-thin-height": `${bar.thinHeight}px`,
    "--body-transport-clip": `url(#${clip})`,
  };
}
