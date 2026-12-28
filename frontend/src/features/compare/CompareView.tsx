import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type WheelEvent } from "react";

import "./CompareView.css";
import { originalUrl } from "../../services/media";
import { pixelsForUnits, wholeThumbUrl } from "../../services/thumbs";
import { useLibrary } from "../../store/library";
import { useSelection } from "../../store/selection";
import { rate } from "../../store/targets";
import { useUi } from "../../store/ui";
import { useReel } from "../../store/useReel";
import { STRINGS } from "../../strings";
import type { MediaItem } from "../../types/media";
import { StarRating } from "../../ui/Stars";
import { useMetadata } from "../shared/useMetadata";

const S = STRINGS.compare;
const MAX_ZOOM = 16;
const START = { zoom: 1, x: 0, y: 0 };

/** Dos fotos lado a lado que se acercan y se mueven a la vez: para decidir
 * cuál de una ráfaga está enfocada. */
export default function CompareView() {
  const pair = useUi((s) => s.pair);
  const items = useLibrary((s) => s.items);
  const reel = useReel().items;
  const [left, right] = useMemo(() => (pair ?? []).map((id) => items.find((item) => item.id === id)), [items, pair]);
  const [view, setView] = useState(START);
  const close = useCallback(() => useUi.getState().setView("library"), []);

  /** Deja `stays` a la izquierda y trae al otro lado la que está a `delta`
   * de la de la derecha. */
  const bring = useCallback((stays: MediaItem | undefined, delta: number) => {
    if (!left || !right || !stays) return;
    const other = stays === left ? right : left;
    const photos = reel.filter(({ kind, id }) => kind === "image" && (id === right.id || (id !== stays.id && id !== other.id)));
    const at = photos.findIndex(({ id }) => id === right.id);
    const next = photos[(at + delta + photos.length) % photos.length];
    if (!next || next.id === stays.id) return;
    useSelection.getState().choose([stays.id, next.id]);
    useUi.setState({ pair: [stays.id, next.id] });
  }, [left, reel, right]);
  const step = useCallback((delta: number) => bring(left, delta), [bring, left]);
  /** La de la derecha es mejor: pasa a ser la que se compara con las demás. */
  const keep = useCallback(() => bring(right, 1), [bring, right]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || document.querySelector('[role="menu"]')) return;
      if (event.key === "Escape") close();
      else if (event.key === "ArrowLeft") step(-1);
      else if (event.key === "ArrowRight") step(1);
      else if (event.key === "ArrowUp") keep();
      else if (event.key === "0") setView(START);
      else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close, keep, step]);

  const drag = useRef<{ x: number; y: number } | null>(null);
  /* En fracciones del hueco: los dos miden lo mismo, y así se mueven igual. */
  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    const box = (event.target as Element).closest(".compare-frame")?.getBoundingClientRect();
    if (!box) return;
    const px = (event.clientX - box.left) / box.width - 0.5;
    const py = (event.clientY - box.top) / box.height - 0.5;
    setView(({ zoom, x, y }) => {
      const next = Math.min(MAX_ZOOM, Math.max(1, zoom * Math.exp(-event.deltaY / 400)));
      if (next === 1) return START;
      return inside({ zoom: next, x: px - (px - x) * (next / zoom), y: py - (py - y) * (next / zoom) });
    });
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !(event.target as Element).closest(".compare-frame")) return;
    drag.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.querySelector(".compare-frame")?.getBoundingClientRect();
    if (!drag.current || !box) return;
    const dx = (event.clientX - drag.current.x) / box.width, dy = (event.clientY - drag.current.y) / box.height;
    drag.current = { x: event.clientX, y: event.clientY };
    setView(({ zoom, x, y }) => inside({ zoom, x: x + dx, y: y + dy }));
  };
  const stop = () => { drag.current = null; };

  if (!left || !right) return <div className="compare is-empty"><p className="compare-hint">{S.missing}</p></div>;
  const style = { "--compare-view": `translate(${view.x * 100}%, ${view.y * 100}%) scale(${view.zoom})` } as CSSProperties;
  return (
    <div className="compare">
      <div className="compare-bar">
        <button type="button" className="cv-btn cv-out" onClick={close}>{S.back}</button>
        <span className="compare-hint">{S.hint}</span>
        <button type="button" className="cv-btn cv-out" onClick={keep}>{S.keep}</button>
        <span className="compare-zoom">{Math.round(view.zoom * 100)}%</span>
      </div>
      <div className="compare-pair" style={style} onWheel={onWheel} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={stop} onPointerCancel={stop} onDoubleClick={() => setView(START)}>
        <Side key={left.id} item={left} />
        <Side key={`2${right.id}`} item={right} />
      </div>
    </div>
  );
}

/** Que no se pueda perder la foto de vista arrastrándola. */
function inside({ zoom, x, y }: typeof START): typeof START {
  const room = (zoom - 1) / 2;
  const hold = (value: number) => Math.min(room, Math.max(-room, value));
  return { zoom, x: hold(x), y: hold(y) };
}

function Side({ item }: { item: MediaItem }) {
  const { meta } = useMetadata(item);
  /* La hora no se parte: «10:05 a. m.» se lee de una vez. */
  const facts = [meta.shutter, meta.aperture, meta.iso && `${STRINGS.meta.iso} ${meta.iso}`, meta.time?.replace(/ /g, "\u00a0")].filter(Boolean).join(" · ");
  return (
    <figure className="compare-side">
      <div className="compare-frame cv-in">
        <div className="compare-photo" data-turns={item.turns || undefined}>
          <img src={wholeThumbUrl(item.path, pixelsForUnits(420))} alt="" draggable={false} />
          <img src={originalUrl(item.path)} alt={item.fileName} decoding="async" draggable={false} />
        </div>
      </div>
      <figcaption className="compare-facts">
        <span className="compare-name">{item.fileName}</span>
        <span>{facts}</span>
        <StarRating value={item.rating} onRate={(value) => rate([item], value)} />
      </figcaption>
    </figure>
  );
}
