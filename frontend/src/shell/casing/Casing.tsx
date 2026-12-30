import { useEffect, useId, useMemo, useRef, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import type { WindowMode } from "../../types/window";
import CasingSurface from "./CasingSurface";
import { FULL, MIN, SHARED } from "./measures";
import { warmPath } from "../../services/shape";
import { bodySize, HALO } from "../../utils/scale";
import { metalRect, windowOutline } from "./metal";
import { planCasing, SLOTS, type CasingPlan, type Rect, type SlotName } from "./plan";
import { platedSilhouette } from "./plates";
import { skinSilhouette } from "./silhouette";
import { useCasingSize } from "./useCasingSize";
import { useWindowRegion } from "./useWindowRegion";
import "./Casing.css";

/* Qué hueco pinta por encima de cuál. Solo importa donde dos se tocan y
 * para que los menús queden sobre el centro. */
const LAYER: Record<SlotName, number> = {
  rail: 1, stage: 1, side: 1, status: 1, transport: 1,
  /* Los iconos, sobre el botón que sale del riel. */
  tiles: 2, title: 2, brand: 2, windowButtons: 3, toolbar: 3, search: 3, orb: 4, menu: 5,
};
/** Por encima de toda la carcasa. */
const FULLSCREEN_LAYER = 50;

/** Lo poco que un hueco le cuenta a su contenido, además de su tamaño. */
function hints(name: SlotName, plan: CasingPlan, mode: WindowMode, unit: number): Record<string, string> {
  if (name === "rail") return { "--slot-inset": `${plan.railInset}px`, "--slot-x": `${plan.slots.rail?.x ?? 0}px` };
  if (name === "transport") {
    const { left, right, gap } = (mode === "min" ? MIN : FULL).transportRow;
    return {
      "--slot-row": `${plan.transportRow}px`,
      "--slot-shift": plan.transportDrop ? `translateY(${plan.transportDrop}px)` : "none",
      "--slot-play-shift": `translateY(${plan.playDrop}px)`,
      "--slot-pad": `0 ${right * unit}px 0 ${left * unit}px`,
      "--slot-gap": `${gap * unit}px`,
      "--slot-seek": `${plan.seekRow}px`,
    };
  }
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
export default function Casing({ mode, fullscreen, readout, side, contents, onToggleSize }: {
  mode: WindowMode;
  /** El centro ocupa el monitor; el resto queda debajo, inerte. */
  fullscreen: boolean;
  /** Se ve la franja de estado o la tira de fotos. */
  readout: boolean;
  /** El panel derecho está abierto. */
  side: boolean;
  contents: Partial<Record<SlotName, ReactNode>>;
  /** Doble clic en cualquier parte vacía de la carcasa. */
  onToggleSize: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const outline = useRef<SVGPathElement>(null);
  const transportClip = `cv-transport-${useId().replace(/:/g, "")}`;
  const outer = useCasingSize(container);
  const { unit, dpr } = outer;
  const shaped = mode === "min";
  /* La carcasa; en la pequeña, la ventana es algo mayor, para el metal. */
  const left = shaped ? HALO.left * unit : 0;
  const width = Math.max(0, outer.width - left);
  const height = Math.max(0, outer.height - (shaped ? HALO.bottom * unit : 0));

  const plan = useMemo(
    () => planCasing({ mode, width, height, unit, readout, side }),
    [mode, width, height, unit, readout, side],
  );
  const parts = useMemo(
    () => (shaped ? skinSilhouette({ width, height, unit }) : platedSilhouette({ width, height, unit }, plan)),
    [shaped, width, height, unit, plan],
  );
  const cut = shaped && !fullscreen ? parts.outline : "";
  const region = useMemo(() => windowOutline(cut, unit), [cut, unit]);
  useWindowRegion(outline, region, dpr);
  const metal = fullscreen ? null : metalRect(shaped, unit, plan.slots.brand);

  /* A tamaño completo se deja listo el recorte de la pequeña, para que
   * volver a ella sea inmediato. */
  useEffect(() => {
    if (shaped) return;
    return warmPath(windowOutline(skinSilhouette({ ...bodySize(unit), unit }).outline, unit), dpr);
  }, [shaped, unit, dpr]);

  /* La zona de arrastre de Tauri trae su propio doble clic, que cambia la
   * ventana sin avisar y se saltaría la animación. Se atiende aquí, con su
   * mismo criterio, y no se le deja llegar. */
  const onMouseDown = (event: MouseEvent) => {
    const onCasing = (event.target as Element).hasAttribute("data-tauri-drag-region");
    if (event.button !== 0 || event.detail !== 2 || !onCasing) return;
    event.preventDefault();
    event.stopPropagation();
    onToggleSize();
  };

  return (
    <div ref={container} className="shell" onMouseDown={onMouseDown} data-mode={mode} data-fullscreen={fullscreen ? "" : undefined}
      style={{ "--casing-pitch": `${SHARED.tabPitch * unit}px` } as CSSProperties}>
      {/* El trazo del recorte; no se pinta. Lo que asoma de la carcasa también la arrastra. */}
      <svg className="casing-region"><path ref={outline} d={region} /></svg>
      <div className="casing-drag" data-tauri-drag-region />
      <div className="casing-body" data-mode={mode} data-fullscreen={fullscreen ? "" : undefined}
        style={{ left, width, height, clipPath: cut ? `path('${cut}')` : undefined }}>
      <CasingSurface size={{ width, height, unit }} parts={parts} shaped={shaped} screen={plan.screen} transportClipId={transportClip} />
      <div className="casing-drag" data-tauri-drag-region />
      {SLOTS.map((name) => {
        const at = plan.slots[name];
        const content = contents[name];
        if (!at || content === undefined) return null;
        const covering = fullscreen && name === "stage";
        return (
          /* La parte vacía de un hueco sigue siendo carcasa: arrastra. */
          <div key={name} className="slot" data-slot={name} data-tauri-drag-region inert={fullscreen && !covering}
            style={{
              ...(covering
                ? { position: "fixed", inset: 0, zIndex: FULLSCREEN_LAYER }
                : { left: at.x, top: at.y, width: at.width, height: at.height, zIndex: LAYER[name] }),
              clipPath: shaped && name === "transport" ? `url(#${transportClip})` : undefined,
              ...hints(name, plan, mode, unit),
            }}>
            {content}
          </div>
        );
      })}
      {metal && <Metal shaped={shaped} at={metal} shadow />}
      </div>
      {metal && <Metal shaped={shaped} at={{ ...metal, x: metal.x + left }} />}
    </div>
  );
}

/** El metal, o la sombra que echa: esa va dentro de la carcasa, que la recorta. */
function Metal({ shaped, at, shadow = false }: { shaped: boolean; at: Rect; shadow?: boolean }) {
  return <img className={`casing-metal${shadow ? " is-shadow" : ""}`} alt="" draggable={false}
    src={shaped ? "/metal/garras.webp" : "/metal/nudo.webp"}
    style={{ left: at.x, top: at.y, width: at.width, height: at.height }} />;
}
