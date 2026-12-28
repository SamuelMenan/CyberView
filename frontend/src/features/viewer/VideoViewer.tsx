import { useLayoutEffect, type RefObject } from "react";

import { openInSystemPlayer } from "../../services/media";
import { pixelsForUnits, wholeThumbUrl } from "../../services/thumbs";
import { useNotice } from "../../store/notice";
import { usePlayable } from "../../store/playable";
import { usePlayback } from "../../store/playback";
import { STRINGS } from "../../strings";
import { noteLeaving } from "../shared/flight";

const S = STRINGS.viewer;

/** El vídeo; o, si WebView2 no lo sabe pintar, su fotograma y qué se está
 * haciendo para remediarlo. */
export default function VideoViewer({ id, path, src, video, playable, waiting, slow }: {
  id: string;
  path: string;
  src: string;
  video: RefObject<HTMLVideoElement | null>;
  playable: boolean;
  /** Sin imagen propia y sin copia lista todavía. */
  waiting: boolean;
  /** El archivo todavía no ha dicho si tiene imagen. */
  slow: boolean;
}) {
  const report = usePlayback((s) => s.report);
  const toggle = usePlayback((s) => s.toggle);
  /* El fotograma en el que se deja es el que vuelve a la galería. */
  useLayoutEffect(() => {
    const element = video.current;
    return () => noteLeaving(id, element);
  }, [id, video, playable, src]);
  /* Una sola caja: lo de dentro cambia mientras se averigua si el vídeo
   * tiene imagen, y lo que se mueve al llegar es esto. */
  return <div className="video-viewer">
    {playable
      ? <video key={src} ref={video} className="viewer-media" src={src} autoPlay
        onPlay={() => report({ playing: true })} onPause={() => report({ playing: false })}
        onEnded={() => report({ playing: false })}
        onTimeUpdate={(event) => report({ position: event.currentTarget.currentTime })}
        onLoadedMetadata={(event) => report({ duration: event.currentTarget.duration, position: 0 })}
        onClick={toggle} />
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
      void openInSystemPlayer(path).catch(useNotice.getState().report);
    }}>{S.playInWindows}</button>}
  </div>;
}

