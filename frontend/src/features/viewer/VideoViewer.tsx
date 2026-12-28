import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import { openExternally } from "../../services/files";
import { pixelsForUnits, wholeThumbUrl } from "../../services/thumbs";
import { useNotice } from "../../store/notice";
import { usePlayable } from "../../store/playable";
import { usePlayback } from "../../store/playback";
import { useWindow } from "../../store/window";
import { STRINGS } from "../../strings";
import type { MediaItem } from "../../types/media";
import { noteLeaving } from "../shared/flight";
import { useMetadata } from "../shared/useMetadata";
import { usePlace } from "./usePlace";

const S = STRINGS.viewer;

/** El vídeo; o, si WebView2 no lo sabe pintar, su fotograma y qué se está
 * haciendo para remediarlo. */
export default function VideoViewer({ item, onEnded, src, video, playable, waiting, slow }: {
  item: MediaItem;
  onEnded: () => void;
  src: string;
  video: RefObject<HTMLVideoElement | null>;
  playable: boolean;
  /** Sin imagen propia y sin copia lista todavía. */
  waiting: boolean;
  /** El archivo todavía no ha dicho si tiene imagen. */
  slow: boolean;
}) {
  const { id, path } = item;
  const place = usePlace(video, item);
  const rate = useMetadata(item).fields.find(({ tag }) => tag === "FrameRate")?.value;
  const report = usePlayback((s) => s.report);
  const toggle = usePlayback((s) => s.toggle);
  /* El fotograma en el que se deja es el que vuelve a la galería. */
  useEffect(() => {
    const frames = Number.parseFloat(rate ?? "");
    if (frames > 0) report({ frameRate: frames });
  }, [rate, report, src]);

  const turned = useRef(item.turns);
  turned.current = item.turns;
  useLayoutEffect(() => {
    const element = video.current;
    /* Girado, su copia saldría sin girar: que se vaya sin viajar. */
    return () => { if (turned.current === 0) noteLeaving(id, element); };
  }, [id, video, playable, src]);
  /* Una sola caja: lo de dentro cambia mientras se averigua si el vídeo
   * tiene imagen, y lo que se mueve al llegar es esto. */
  return <div className="video-viewer" data-turns={item.turns || undefined}>
    {playable
      ? <video key={src} ref={video} className="viewer-media" src={src} autoPlay
        onPlay={() => report({ playing: true })} onPause={() => report({ playing: false })}
        onEnded={() => { report({ playing: false }); onEnded(); }}
        onTimeUpdate={({ currentTarget: { currentTime, duration } }) => {
          report({ position: currentTime });
          place.track(currentTime, duration);
        }}
        onLoadedMetadata={(event) => {
          report({ duration: event.currentTarget.duration, position: 0 });
          place.resume();
        }}
        onClick={toggle} onDoubleClick={() => {
          const { fullscreen, setFullscreen } = useWindow.getState();
          setFullscreen(!fullscreen);
        }} />
      : <img className="viewer-still" src={wholeThumbUrl(path, pixelsForUnits(420))} alt="" />}
    {waiting && (slow
      ? <div className="viewer-notice" role="status"><p>{S.reading}</p></div>
      : <CopyNotice path={path} />)}
  </div>;
}

function CopyNotice({ path }: { path: string }) {
  const status = usePlayable((s) => s.status);
  const fraction = usePlayable((s) => s.fraction);
  return <div className="viewer-notice" role="status">
    <p>{status === "preparing" ? `${S.preparing} ${Math.round(fraction * 100)}%` : S.noPicture}</p>
    {status === "failed" && <button type="button" className="cv-btn cv-out" onClick={() => {
      void openExternally(path).catch(useNotice.getState().report);
    }}>{S.playInWindows}</button>}
  </div>;
}

