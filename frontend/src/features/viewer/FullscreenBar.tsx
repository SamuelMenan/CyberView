/* Los mandos a pantalla completa: una cápsula de cristal sobre la imagen.
 *
 * Lleva solo lo que se usa mirando, y se va sola cuando el ratón se queda
 * quieto. Ajustar y tamaño real están en el campo del zoom y en el doble
 * clic; parar y cerrar, al salir. */

import type { ReactNode, Ref } from "react";

import "./FullscreenBar.css";
import { usePlayable } from "../../store/playable";
import { usePlayback } from "../../store/playback";
import { useUi } from "../../store/ui";
import { useWindow } from "../../store/window";
import { formatDuration, STRINGS } from "../../strings";
import Slider from "../../ui/Slider";
import { VOLUME_STEP } from "../../utils/track";
import BarKey from "./BarKey";
import type { useSlideshow } from "./useSlideshow";

const S = STRINGS.viewer;

export default function FullscreenBar({ file, slideshow, step, options, photoToolsRef }: {
  file: { isPhoto: boolean; position: number; count: number };
  slideshow: ReturnType<typeof useSlideshow>;
  step: (delta: number) => void;
  /** El botón del menú de opciones. */
  options: ReactNode;
  photoToolsRef: Ref<HTMLDivElement>;
}) {
  const setFullscreen = useWindow((s) => s.setFullscreen);
  const thumbs = useUi((s) => s.filmstripVisible);
  const setThumbs = useUi((s) => s.setFilmstripVisible);
  const several = file.count > 1;
  return <div className="full-bar viewer-chrome cv-glass-dark" role="group" aria-label={S.controls}>
    <div className="full-bar-part">
      <BarKey glyph="previous" label={S.previous} onPress={several ? () => step(-1) : undefined} />
      {file.isPhoto
        ? <BarKey glyph={slideshow.on ? "pause" : "play"} label={slideshow.on ? S.pauseSlideshow : S.slideshow}
            onPress={several ? slideshow.toggle : undefined} />
        : <PlayKey />}
      <BarKey glyph="next" label={S.next} onPress={several ? () => step(1) : undefined} />
      <span className="full-bar-text">{file.position} / {file.count}</span>
    </div>
    {file.isPhoto ? <div className="full-bar-part" ref={photoToolsRef} /> : <VideoTools />}
    <div className="full-bar-part">
      <BarKey glyph="thumbnails" label={S.thumbnails} pressed={thumbs} onPress={() => setThumbs(!thumbs)} />
      {options}
      <BarKey glyph="restore" label={S.exitFullscreen} onPress={() => setFullscreen(false)} />
    </div>
  </div>;
}

/** Si hay un vídeo que obedezca. */
const useLive = () => {
  const preparing = usePlayable((s) => s.status === "preparing");
  return usePlayback((s) => s.active) && !preparing;
};

function PlayKey() {
  const live = useLive();
  const playing = usePlayback((s) => s.playing);
  const toggle = usePlayback((s) => s.toggle);
  return <BarKey glyph={playing ? "pause" : "play"} label={playing ? STRINGS.foot.pause : STRINGS.foot.play}
    onPress={live ? toggle : undefined} />;
}

/* Aparte: el tiempo cambia varias veces por segundo. */
function VideoTools() {
  const live = useLive();
  const { position, duration, volume, muted, seekTo, setVolume, toggleMute } = usePlayback();
  const silent = muted || volume === 0;
  return <>
    <div className="full-bar-part">
      <span className="full-bar-text">{formatDuration(position)}</span>
      <Slider lever="line" className="full-bar-seek" label={STRINGS.foot.seek}
        value={duration > 0 ? position / duration : 0} onChange={live ? seekTo : undefined} />
      <span className="full-bar-text">{formatDuration(duration)}</span>
    </div>
    <div className="full-bar-part">
      <BarKey glyph={silent ? "muted" : "speaker"} label={silent ? STRINGS.foot.unmute : STRINGS.foot.mute} onPress={toggleMute} />
      <Slider lever="line" className="full-bar-volume" label={STRINGS.foot.volume} step={VOLUME_STEP} vertical
        value={volume} shown={silent ? 0 : volume} onChange={setVolume} />
    </div>
  </>;
}
