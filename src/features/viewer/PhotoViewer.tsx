import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import MediaGlyph from "../../components/MediaGlyph";
import { STRINGS, formatResolution } from "../../strings";
import { clampPan, fitScale, rotatedSize, visibleArea, zoomAt } from "./geometry";
import type { Point, Size } from "./geometry";

const ZERO = { x: 0, y: 0 };
const EMPTY = { width: 0, height: 0 };
const S = STRINGS.viewer;

export interface PhotoMemory { percent: number; centre: Point }

export default function PhotoViewer({ src, name, onReady, memory, remember, controlsHost }: {
  src: string; name: string; onReady: (ready: boolean) => void;
  memory: PhotoMemory | null; remember: (value: PhotoMemory) => void;
  controlsHost?: HTMLElement | null;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState(EMPTY);
  const [natural, setNatural] = useState(EMPTY);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [turns, setTurns] = useState(0);
  const [manual, setManual] = useState<number | null>(memory?.percent ?? null);
  const [pan, setPan] = useState(ZERO);
  const [dragging, setDragging] = useState(false);
  const [animated, setAnimated] = useState(false);
  const [dpr, setDpr] = useState(window.devicePixelRatio || 1);
  const initialMemory = useRef(memory);
  const drag = useRef<{ id: number; start: Point; pan: Point } | null>(null);
  const image = rotatedSize(natural, turns);
  const fit = fitScale(image, box);
  // 100% is one source pixel per physical display pixel, including Windows scaling.
  const scale = manual === null ? fit : manual / 100 / dpr;
  const bounded = clampPan(pan, image, box, scale);
  const movable = image.width * scale > box.width + 1 || image.height * scale > box.height + 1;
  const percent = Math.round(scale * dpr * 100);
  const area = status === "ready" ? visibleArea(image, box, scale, bounded) : null;

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const read = () => {
      setBox({ width: element.clientWidth, height: element.clientHeight });
      setDpr(window.devicePixelRatio || 1);
      setAnimated(false);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    let density: MediaQueryList;
    const watchDensity = () => {
      density?.removeEventListener("change", watchDensity);
      read();
      density = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      density.addEventListener("change", watchDensity);
    };
    watchDensity();
    window.addEventListener("resize", read);
    return () => { observer.disconnect(); density.removeEventListener("change", watchDensity); window.removeEventListener("resize", read); };
  }, []);

  useEffect(() => { onReady(status === "ready"); }, [status, onReady]);
  useEffect(() => {
    if (status !== "ready") return;
    remember({ percent, centre: { x: -bounded.x / (image.width * scale), y: -bounded.y / (image.height * scale) } });
  }, [status, percent, bounded.x, bounded.y, image.width, image.height, scale, remember]);

  function adjust(next: number, anchor: Point = ZERO, smooth = true) {
    if (status !== "ready") return;
    const density = window.devicePixelRatio || 1;
    const value = Math.min(1600, Math.max(Math.min(5, fit * density * 100), next));
    setDpr(density);
    setAnimated(smooth);
    setPan(clampPan(zoomAt(bounded, anchor, scale, value / 100 / density), image, box, value / 100 / density));
    setManual(value);
  }
  function reset() { setAnimated(true); setManual(null); setPan(ZERO); }
  function anchorAt(clientX: number, clientY: number): Point {
    const rect = viewport.current!.getBoundingClientRect();
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
  }

  // A native non-passive listener also handles precision touchpad pinch (ctrl+wheel).
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.height : 1);
      adjust(scale * dpr * 100 * Math.exp(-Math.max(-100, Math.min(100, delta)) * 0.003), anchorAt(event.clientX, event.clientY), false);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  });

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('input,textarea,select,button,a,[contenteditable="true"],[role="menu"],[role="menubar"],[role="dialog"]')) return;
      if (event.key === "+" || event.key === "=") adjust(scale * dpr * 125);
      else if (event.key === "-") adjust(scale * dpr * 80);
      else if (event.key === "0") reset();
      else if (event.key === "1") adjust(100);
      else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });

  function down(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !movable) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, pan: bounded };
    setAnimated(false); setDragging(true);
  }
  function move(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    setPan(clampPan({ x: current.pan.x + event.clientX - current.start.x, y: current.pan.y + event.clientY - current.start.y }, image, box, scale));
  }
  function release() { drag.current = null; setDragging(false); }

  const photoTools = (
    <div className="photo-tools viewer-chrome" role="group" aria-label={S.zoom}>
      <button className="transport-key viewer-dial" disabled={status !== "ready"} title={S.zoomOut} aria-label={S.zoomOut} onClick={() => adjust(scale * dpr * 80)}><MediaGlyph name="minus" /></button>
      <select className="photo-zoom cv-in" aria-label={S.zoom} disabled={status !== "ready"} value={manual === null ? "fit" : String(percent)}
        onChange={(event) => event.target.value === "fit" ? reset() : adjust(Number(event.target.value))}>
        <option value="fit">{S.fit}</option>
        {[...new Set([25, 50, 100, 200, 400, 800, 1600, ...(manual === null ? [] : [percent])])].sort((a,b) => a-b).map(value => <option key={value} value={value}>{value}%</option>)}
      </select>
      <button className="transport-key viewer-dial" disabled={status !== "ready"} title={S.zoomIn} aria-label={S.zoomIn} onClick={() => adjust(scale * dpr * 125)}><MediaGlyph name="plus" /></button>
      <button className="transport-key viewer-dial" disabled={status !== "ready"} title={S.actualSize} onClick={() => adjust(100)} aria-label={S.actualSize}><MediaGlyph name="actual" /></button>
      <button className="transport-key viewer-dial" disabled={status !== "ready"} title={S.fitHint} aria-pressed={manual === null} onClick={reset} aria-label={S.fitHint}><MediaGlyph name="fit" /></button>
      <button className="transport-key viewer-dial" disabled={status !== "ready"} title={S.rotate} aria-label={S.rotate} onClick={() => { setTurns((turns + 1) % 4); setPan(ZERO); setAnimated(false); }}><MediaGlyph name="rotate" /></button>
      {status === "ready" && <span className="photo-resolution">{formatResolution(natural.width, natural.height)}</span>}
    </div>
  );

  return <div className="photo-viewer">
    <div className="photo-viewport" ref={viewport} data-pan={movable || undefined} data-dragging={dragging || undefined}
      onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
      onDoubleClick={(event) => manual === null ? adjust(100, anchorAt(event.clientX, event.clientY)) : reset()}>
      <img key={attempt} className={`photo-image${animated ? " is-animated" : ""}`} src={src} alt={name} draggable={false}
        style={{ width: natural.width, height: natural.height, visibility: status === "ready" ? "visible" : "hidden",
          transform: `translate(-50%, -50%) translate(${bounded.x}px, ${bounded.y}px) rotate(${turns * 90}deg) scale(${scale})` }}
        onLoad={(event) => {
          const next: Size = { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight };
          setNatural(next); setStatus("ready");
          if (initialMemory.current) {
            const saved = initialMemory.current;
            setPan({ x: -saved.centre.x * next.width * saved.percent / 100 / dpr, y: -saved.centre.y * next.height * saved.percent / 100 / dpr });
            initialMemory.current = null;
          }
        }} onError={() => setStatus("error")} />
      {status !== "ready" && <div className="photo-message" role="status">
        <p>{status === "loading" ? S.loading : S.imageError}</p>
        {status === "error" && <button className="cv-btn cv-out" onClick={() => { setStatus("loading"); setAttempt(attempt + 1); }}>{S.retry}</button>}
      </div>}
    </div>
    {movable && area && <div className="photo-map cv-in" title={S.navigator} aria-hidden="true" style={{ aspectRatio: `${image.width} / ${image.height}` }}>
      <div className="photo-map-area" style={{ left: `${area.x * 100}%`, top: `${area.y * 100}%`, width: `${area.width * 100}%`, height: `${area.height * 100}%` }} />
    </div>}
    {controlsHost ? createPortal(photoTools, controlsHost) : photoTools}
  </div>;
}
