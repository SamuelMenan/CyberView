/* Cómo se ve la foto dentro de su hueco: escala, desplazamiento y giro.
 * No sabe de imágenes ni de botones; `geometry.ts` pone la aritmética. */

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { clampPan, fitScale, rotatedSize, visibleArea, zoomAt, type Point, type Size } from "./geometry";

const CENTRE = { x: 0, y: 0 };
const EMPTY = { width: 0, height: 0 };
const STEP = 1.25;
const MAX_PERCENT = 1600;
const TYPING = 'input,textarea,select,button,a,[contenteditable="true"],[role="menu"],[role="menubar"],[role="dialog"]';

/** Dónde se estaba mirando, para seguir ahí en la foto siguiente. */
export interface PhotoMemory { percent: number; centre: Point }

/** El tamaño del hueco y la densidad, al día aunque cambien. */
function useViewport(viewport: RefObject<HTMLElement | null>, onChange: () => void) {
  const [box, setBox] = useState<Size>(EMPTY);
  const [dpr, setDpr] = useState(window.devicePixelRatio || 1);
  const changed = useRef(onChange);
  changed.current = onChange;

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const read = () => {
      setBox({ width: element.clientWidth, height: element.clientHeight });
      setDpr(window.devicePixelRatio || 1);
      changed.current();
    };
    const observer = new ResizeObserver(read);
    observer.observe(element);
    /* La consulta caduca al cambiar de densidad: hay que renovarla. */
    let density: MediaQueryList;
    const watchDensity = () => {
      density?.removeEventListener("change", watchDensity);
      read();
      density = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      density.addEventListener("change", watchDensity);
    };
    watchDensity();
    window.addEventListener("resize", read);
    return () => {
      observer.disconnect();
      density.removeEventListener("change", watchDensity);
      window.removeEventListener("resize", read);
    };
  }, [viewport]);
  return { box, dpr, setDpr };
}

export function useZoom(viewport: RefObject<HTMLElement | null>, natural: Size, memory: PhotoMemory | null) {
  const [turns, setTurns] = useState(0);
  /** El porcentaje elegido, o `null` si la foto se ajusta sola. */
  const [manual, setManual] = useState<number | null>(memory?.percent ?? null);
  const [pan, setPan] = useState<Point>(CENTRE);
  const [animated, setAnimated] = useState(false);
  const { box, dpr, setDpr } = useViewport(viewport, () => setAnimated(false));
  const pending = useRef(memory);

  const ready = natural.width > 0;
  const image = rotatedSize(natural, turns);
  const fit = fitScale(image, box);
  // Al 100 %, un píxel de la foto es un píxel físico de la pantalla.
  const scale = manual === null ? fit : manual / 100 / dpr;
  const position = clampPan(pan, image, box, scale);
  const movable = image.width * scale > box.width + 1 || image.height * scale > box.height + 1;
  const percent = scale * dpr * 100;

  function zoomTo(next: number, anchor: Point = CENTRE, smooth = true) {
    if (!ready) return;
    const density = window.devicePixelRatio || 1;
    const value = Math.min(MAX_PERCENT, Math.max(Math.min(5, fit * density * 100), next));
    const target = value / 100 / density;
    setDpr(density);
    setAnimated(smooth);
    setPan(clampPan(zoomAt(position, anchor, scale, target), image, box, target));
    setManual(value);
  }
  function fitToView() { setAnimated(true); setManual(null); setPan(CENTRE); }
  function rotate() { setTurns((turns + 1) % 4); setPan(CENTRE); setAnimated(false); }
  function anchorAt(event: { clientX: number; clientY: number }): Point {
    const rect = viewport.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
  }
  const zoomIn = () => zoomTo(percent * STEP);
  const zoomOut = () => zoomTo(percent / STEP);

  /* A mano y no con `onWheel`: React lo registra pasivo y no deja frenar
   * el zoom de la página que trae el pellizco del panel táctil. */
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.height : 1);
      zoomTo(percent * Math.exp(-Math.max(-100, Math.min(100, delta)) * 0.003), anchorAt(event), false);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  });

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLElement && event.target.closest(TYPING)) return;
      if (event.key === "+" || event.key === "=") zoomIn();
      else if (event.key === "-") zoomOut();
      else if (event.key === "0") fitToView();
      else if (event.key === "1") zoomTo(100);
      else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });

  return {
    scale, position, turns, animated, movable, fitted: manual === null, percent: Math.round(percent),
    area: ready ? visibleArea(image, box, scale, position) : null,
    image, zoomTo, zoomIn, zoomOut, fitToView, rotate, anchorAt,
    /** Vuelve a donde se miraba en la foto anterior. Una vez. */
    restore(size: Size) {
      const saved = pending.current;
      pending.current = null;
      if (!saved) return;
      const at = saved.percent / 100 / dpr;
      setPan({ x: -saved.centre.x * size.width * at, y: -saved.centre.y * size.height * at });
    },
    drag: useDrag({
      enabled: movable,
      from: position,
      onStart: () => setAnimated(false),
      onMove: (to) => setPan(clampPan(to, image, box, scale)),
    }),
  };
}

function useDrag({ enabled, from, onStart, onMove }: {
  enabled: boolean; from: Point; onStart: () => void; onMove: (to: Point) => void;
}) {
  const [active, setActive] = useState(false);
  const start = useRef<{ id: number; at: Point; from: Point } | null>(null);
  const release = () => { start.current = null; setActive(false); };
  return {
    active,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0 || !enabled) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { id: event.pointerId, at: { x: event.clientX, y: event.clientY }, from };
        onStart();
        setActive(true);
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const held = start.current;
        if (held?.id !== event.pointerId) return;
        onMove({ x: held.from.x + event.clientX - held.at.x, y: held.from.y + event.clientY - held.at.y });
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
    },
  };
}
