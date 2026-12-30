/* La barra del tiempo. Al pasar el ratón enseña qué se ve en ese momento,
 * con un segundo vídeo mudo del mismo archivo: el que suena no se toca. */

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import "./SeekBar.css";
import { formatDuration, STRINGS } from "../../strings";
import Slider from "../../ui/Slider";

export interface Film {
  /** El mismo archivo que está sonando. */
  src: string;
  /** Cuartos de vuelta, como se ve en el visor. */
  turns: number;
  duration: number;
}

export default function SeekBar({ progress, seek, film }: { progress: number; seek?: (fraction: number) => void; film?: Film }) {
  const [at, setAt] = useState<number | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  return (
    <div className="transport-seek" ref={bar}>
      <Slider lever="groove" value={progress} label={STRINGS.foot.seek} onChange={seek} onHover={setAt} />
      {film && at !== null && bar.current &&
        createPortal(<Peek film={film} at={at} bar={bar.current.getBoundingClientRect()} />, document.body)}
    </div>
  );
}

/* En el cuerpo de la página, como los menús: el hueco de la barra recorta. */
function Peek({ film: { src, turns, duration }, at, bar }: { film: Film; at: number; bar: DOMRect }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const wanted = useRef(0);
  wanted.current = at * duration;

  /* De uno en uno: pedir otro fotograma antes de que llegue el anterior
   * lo cancela, y moviendo el ratón no llegaría ninguno. */
  const catchUp = () => {
    const element = video.current;
    if (!element || element.readyState === 0 || element.seeking) return;
    if (Math.abs(element.currentTime - wanted.current) > 0.05) element.currentTime = wanted.current;
  };
  useEffect(catchUp, [at]);
  /* Un vídeo quitado de la página sigue cargando hasta que se recoge. */
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.src = src;
    return () => { element.removeAttribute("src"); element.load(); };
  }, [src]);

  return (
    <div className="seek-peek"
      style={{ "--peek-at": `${bar.left + bar.width * at}px`, bottom: window.innerHeight - bar.top } as CSSProperties} aria-hidden="true">
      <div className="seek-peek-film" data-turns={turns || undefined} data-ready={ready || undefined}>
        <video ref={video} muted preload="auto" onLoadedMetadata={catchUp}
          onSeeked={() => { setReady(true); catchUp(); }} />
      </div>
      <span className="seek-peek-time">{formatDuration(wanted.current)}</span>
    </div>
  );
}
