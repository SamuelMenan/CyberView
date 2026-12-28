import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { STRINGS } from "../../strings";
import type { Size } from "./geometry";
import PhotoTools from "./PhotoTools";
import { useZoom, type PhotoMemory } from "./useZoom";
import { noteLeaving } from "../shared/flight";

export type { PhotoMemory };
const S = STRINGS.viewer;
const UNKNOWN = { width: 0, height: 0 };
/** Lo que la miniatura aguanta debajo, para que el cambio no parpadee. */
const OVERLAP_MS = 250;

export default function PhotoViewer({ id, src, name, placeholder, glimpse, onReady, memory, remember, controlsHost, turns, onRotate }: {
  id?: string;
  /** Sin ella todavía: se está pasando deprisa. */
  src: string | undefined; name: string;
  /** La miniatura: se ve al momento, mientras la tarjeta entrega la foto. */
  placeholder?: string;
  /** La copia que la cámara dejó dentro: nítida, y llega mucho antes que la foto. */
  glimpse?: string; onReady: (ready: boolean) => void;
  memory: PhotoMemory | null; remember: (value: PhotoMemory) => void;
  controlsHost?: HTMLElement | null;
  /** Cómo la dejó girada quien la mira, y el aviso de que la gira más. */
  turns?: number; onRotate?: () => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>(UNKNOWN);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const ready = status === "ready";
  const [stand, setStand] = useState<"waiting" | "shown" | "gone">("waiting");
  const zoom = useZoom(viewport, size, memory, turns, onRotate);
  const { scale, position, image, percent, area } = zoom;

  useEffect(() => { onReady(ready); }, [ready, onReady]);
  useEffect(() => {
    if (!ready) return;
    remember({ percent, centre: { x: -position.x / (image.width * scale), y: -position.y / (image.height * scale) } });
  }, [ready, percent, position.x, position.y, image.width, image.height, scale, remember]);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setStand("gone"), OVERLAP_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  /* Al irse deja dicho dónde se veía: de ahí sale el viaje de vuelta. */
  const turned = useRef(false);
  turned.current = zoom.turns % 4 !== 0;
  useLayoutEffect(() => {
    const box = viewport.current;
    return () => {
      const photo = box?.querySelector<HTMLImageElement>(".photo-image");
      const visible = photo?.style.visibility === "visible" ? photo : [...box?.querySelectorAll<HTMLImageElement>(".photo-stand") ?? []].reverse().find((img) => img.naturalWidth > 0);
      if (id !== undefined) noteLeaving(id, visible ?? null, turned.current);
    };
  }, [id]);
  /* Con la vista ya movida, la miniatura asomaría por detrás. */
  const standing = placeholder !== undefined && stand !== "gone" && status !== "error"
    && !memory && zoom.fitted && zoom.turns === 0;
  const tools = <PhotoTools zoom={zoom} ready={ready} size={size} />;
  return <div className="photo-viewer">
    <div className="photo-viewport" ref={viewport} data-pan={zoom.movable || undefined} data-dragging={zoom.drag.active || undefined}
      {...zoom.drag.handlers}
      onDoubleClick={(event) => (zoom.fitted ? zoom.zoomTo(100, zoom.anchorAt(event)) : zoom.fitToView())}>
      {standing && [placeholder, glimpse].map((url, layer) => url !== undefined &&
        <img key={layer} className="photo-stand" src={url} alt="" draggable={false} onLoad={() => setStand("shown")} />)}
      <img key={attempt} className="photo-image" data-motion={zoom.motion} src={src} alt={name} draggable={false}
        style={{ width: size.width, height: size.height, visibility: ready ? "visible" : "hidden",
          transform: `translate(-50%, -50%) translate(${position.x}px, ${position.y}px) rotate(${zoom.turns * 90}deg) scale(${scale})` }}
        onLoad={({ currentTarget: { naturalWidth: width, naturalHeight: height } }) => {
          setSize({ width, height });
          setStatus("ready");
          zoom.restore({ width, height });
        }}
        onError={() => setStatus("error")} />
      {!ready && !(standing && stand === "shown") && <div className="photo-message" role="status">
        <p>{status === "loading" ? S.loading : S.imageError}</p>
        {status === "error" && <button type="button" className="cv-btn cv-out"
          onClick={() => { setStatus("loading"); setAttempt(attempt + 1); }}>{S.retry}</button>}
      </div>}
    </div>
    {zoom.movable && area && <div className="photo-map cv-in" title={S.navigator} aria-hidden="true" style={{ aspectRatio: `${image.width} / ${image.height}` }}>
      <div className="photo-map-area" style={{ left: `${area.x * 100}%`, top: `${area.y * 100}%`, width: `${area.width * 100}%`, height: `${area.height * 100}%` }} />
    </div>}
    {controlsHost ? createPortal(tools, controlsHost) : tools}
  </div>;
}
