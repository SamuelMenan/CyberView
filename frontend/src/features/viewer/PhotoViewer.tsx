import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { STRINGS } from "../../strings";
import type { Size } from "./geometry";
import PhotoTools from "./PhotoTools";
import { useZoom, type PhotoMemory } from "./useZoom";

export type { PhotoMemory };
const S = STRINGS.viewer;
const UNKNOWN = { width: 0, height: 0 };

export default function PhotoViewer({ src, name, onReady, memory, remember, controlsHost }: {
  src: string; name: string; onReady: (ready: boolean) => void;
  memory: PhotoMemory | null; remember: (value: PhotoMemory) => void;
  controlsHost?: HTMLElement | null;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>(UNKNOWN);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const ready = status === "ready";
  const zoom = useZoom(viewport, size, memory);
  const { scale, position, image, percent, area } = zoom;

  useEffect(() => { onReady(ready); }, [ready, onReady]);
  useEffect(() => {
    if (!ready) return;
    remember({ percent, centre: { x: -position.x / (image.width * scale), y: -position.y / (image.height * scale) } });
  }, [ready, percent, position.x, position.y, image.width, image.height, scale, remember]);

  const tools = <PhotoTools zoom={zoom} ready={ready} size={size} />;
  return <div className="photo-viewer">
    <div className="photo-viewport" ref={viewport} data-pan={zoom.movable || undefined} data-dragging={zoom.drag.active || undefined}
      {...zoom.drag.handlers}
      onDoubleClick={(event) => (zoom.fitted ? zoom.zoomTo(100, zoom.anchorAt(event)) : zoom.fitToView())}>
      <img key={attempt} className={`photo-image${zoom.animated ? " is-animated" : ""}`} src={src} alt={name} draggable={false}
        style={{ width: size.width, height: size.height, visibility: ready ? "visible" : "hidden",
          transform: `translate(-50%, -50%) translate(${position.x}px, ${position.y}px) rotate(${zoom.turns * 90}deg) scale(${scale})` }}
        onLoad={({ currentTarget: { naturalWidth: width, naturalHeight: height } }) => {
          setSize({ width, height });
          setStatus("ready");
          zoom.restore({ width, height });
        }}
        onError={() => setStatus("error")} />
      {!ready && <div className="photo-message" role="status">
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
