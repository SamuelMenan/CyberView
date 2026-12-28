import { useCallback, useRef, useState, type CSSProperties } from "react";
import "./ViewerView.css";
import PhotoViewer, { type PhotoMemory } from "./PhotoViewer";
import VideoViewer from "./VideoViewer";
import ViewerAmbient from "./ViewerAmbient";
import ViewerControls from "./ViewerControls";
import ViewerFilmstrip from "./ViewerFilmstrip";
import ViewerInfo from "./ViewerInfo";
import { usePreloadNext } from "./usePreloadNext";
import PictureSettings from "./PictureSettings";
import { useArrival } from "./useArrival";
import { useContinuation } from "./useContinuation";
import { useQuietControls } from "./useQuietControls";
import { useSettled } from "./useSettled";
import { useSlideshow } from "./useSlideshow";
import { useViewer } from "./useViewer";
import { usePicture } from "../../store/picture";
import { turn } from "../../store/targets";
import { useReel } from "../../store/useReel";
import { useSettings } from "../../store/settings";
import { useUi } from "../../store/ui";
import { useWindow } from "../../store/window";
import { copyUrl, MAX_THUMB, pixelsFor, wholeThumbUrl } from "../../services/thumbs";
import { Fill } from "../../ui/Outlet";
import { filterOf } from "../../utils/picture";

export default function ViewerView() {
  const root = useRef<HTMLDivElement>(null);
  const { items: reel, index, step: move } = useReel();
  const fullscreen = useWindow((s) => s.fullscreen);
  const thumbs = useUi((s) => s.filmstripVisible);
  const [info, setInfo] = useState(false);
  const [keepZoom, setKeepZoom] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /** La ruta de la foto que ya está en pantalla. */
  const [loaded, setLoaded] = useState<string | null>(null);
  /* Dónde se dibujan los mandos: a pantalla completa, en una barra propia;
   * los de la foto, en un hueco dentro de los demás. */
  const [fullscreenDock, setFullscreenDock] = useState<HTMLDivElement | null>(null);
  const [photoTools, setPhotoTools] = useState<HTMLDivElement | null>(null);
  const memory = useRef<PhotoMemory | null>(null);
  const remember = useCallback((value: PhotoMemory) => { memory.current = value; }, []);

  const slideshow = useSlideshow({ reel, index, loaded, paused: menuOpen });
  const { stop } = slideshow;
  const step = useCallback((delta: number) => { stop(); move(delta); }, [move, stop]);
  const { current, source, close } = useViewer(step);
  const { quiet, handlers } = useQuietControls(root, fullscreen, menuOpen);
  usePreloadNext(reel, index, loaded);
  const settled = useSettled(index);
  useArrival(root, { id: current?.id, index, count: reel.length });
  /* La misma miniatura que la galería: ya está hecha. */
  const thumbPixels = pixelsFor(useSettings((s) => s.thumbStep));

  const path = current?.path ?? null;
  const ended = useContinuation(reel, index);
  const filter = filterOf(usePicture((s) => s.picture));
  const pictureVisible = useUi((s) => s.pictureVisible);
  const onReady = useCallback((ready: boolean) => setLoaded(ready ? path : null), [path]);

  if (!current || !source) return null;
  const strip = <ViewerFilmstrip items={reel} index={index} onNavigate={stop} />;
  return <div ref={root} tabIndex={-1} data-fullscreen={fullscreen || undefined} {...handlers}
    className={`viewer${fullscreen && quiet && !menuOpen ? " is-quiet" : ""}`}>
    <div className="viewer-frame" style={filter ? { "--viewer-picture": filter } as CSSProperties : undefined}>
      <ViewerAmbient src={current.kind === "image" ? wholeThumbUrl(current.path, thumbPixels) : null} />
      {current.kind === "image"
        ? <PhotoViewer key={current.path} id={current.id} src={settled ? source.src : undefined} name={current.fileName}
          placeholder={wholeThumbUrl(current.path, thumbPixels)} glimpse={copyUrl(current.path, MAX_THUMB)} onReady={onReady}
          memory={keepZoom ? memory.current : null} remember={remember} controlsHost={photoTools}
          turns={current.turns} onRotate={() => turn([current], 1)} />
        : <VideoViewer key={current.path} item={current} onEnded={ended} {...source} />}
      {info && <ViewerInfo item={current} />}
      {pictureVisible && <PictureSettings />}
    </div>
    {thumbs && (fullscreen ? strip : <Fill name="status">{strip}</Fill>)}
    <ViewerControls
      file={{ name: current.fileName, isPhoto: current.kind === "image", position: index + 1, count: reel.length }}
      slideshow={slideshow}
      options={{ info, setInfo, keepZoom, setKeepZoom }}
      step={step} close={close} quiet={quiet} onMenuOpen={setMenuOpen}
      dockHost={fullscreenDock} photoToolsRef={setPhotoTools} />
    <div className="viewer-fullscreen-dock" hidden={!fullscreen} ref={setFullscreenDock} />
  </div>;
}
