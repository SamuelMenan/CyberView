import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./ViewerView.css";
import ViewerControls from "../features/viewer/ViewerControls";
import PhotoViewer from "../features/viewer/PhotoViewer";
import type { PhotoMemory } from "../features/viewer/PhotoViewer";
import ViewerFilmstrip from "../features/viewer/ViewerFilmstrip";
import ViewerInfo from "../features/viewer/ViewerInfo";
import { useViewer } from "../features/viewer/useViewer";
import { openInSystemPlayer, originalUrl } from "../services/media";
import { pixelsForUnits, wholeThumbUrl } from "../services/thumbs";
import { useNotice } from "../store/notice";
import { useSelection } from "../store/selection";
import { useUi } from "../store/ui";
import { STRINGS } from "../strings";

export default function ViewerView() {
  const [slideshow, setSlideshow] = useState(false);
  const pauseSlideshow = useCallback(() => setSlideshow(false), []);
  const {current, reel, step, count, index, picture, ready, playable, src, video, report, toggle,
    copyStatus, copyFraction, fullscreen, setFullscreen, close} = useViewer(pauseSlideshow);
  const thumbs = useUi((state) => state.filmstripVisible);
  const setThumbs = useUi((state) => state.setFilmstripVisible);
  const [info, setInfo] = useState(false);
  const [keepZoom, setKeepZoom] = useState(false);
  const [interval, setIntervalSeconds] = useState(5);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [shellDock, setShellDock] = useState<HTMLElement | null>(null);
  const [filmstripHost, setFilmstripHost] = useState<HTMLElement | null>(null);
  const [fullscreenDock, setFullscreenDock] = useState<HTMLDivElement | null>(null);
  const [photoToolsHost, setPhotoToolsHost] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    setShellDock(document.getElementById("viewer-transport-host"));
    setFilmstripHost(document.getElementById("viewer-filmstrip-host"));
  }, []);
  const lastActivity = useRef(0);
  const hoveringControls = useRef(false);
  const memory = useRef<PhotoMemory | null>(null);
  const remember = useCallback((value: PhotoMemory) => { memory.current = value; }, []);
  const onReady = useCallback((value: boolean) => setLoaded(value ? current?.path ?? null : null), [current?.path]);
  const wake = useCallback(() => { lastActivity.current = Date.now(); setQuiet(false); }, []);

  useEffect(() => {
    if (!fullscreen) return;
    const stage = root.current?.closest(".body-stage");
    if (!stage?.parentElement) return;
    const background = Array.from(stage.parentElement.children)
      .filter((element): element is HTMLElement => element instanceof HTMLElement && element !== stage);
    const previous = background.map(element => element.inert);
    background.forEach(element => { element.inert = true; });
    root.current?.focus({ preventScroll: true });
    return () => background.forEach((element, index) => { element.inert = previous[index]; });
  }, [fullscreen]);

  useEffect(() => {
    wake();
    if (!fullscreen) return;
    const timer = window.setInterval(() => {
      const focused = root.current?.contains(document.activeElement) && document.activeElement !== root.current && document.activeElement?.matches(":focus-visible");
      if (!menuOpen && !focused && !hoveringControls.current && Date.now() - lastActivity.current > 2500) setQuiet(true);
    }, 500);
    document.addEventListener("keydown", wake);
    return () => { window.clearInterval(timer); document.removeEventListener("keydown", wake); };
  }, [fullscreen, menuOpen, wake]);

  useEffect(() => {
    if (!slideshow) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || menuOpen) return;
      event.preventDefault(); setSlideshow(false);
    };
    document.addEventListener("keydown", escape, true);
    return () => document.removeEventListener("keydown", escape, true);
  }, [slideshow, menuOpen]);

  useEffect(() => {
    if (current?.kind === "video") setSlideshow(false);
    if (!slideshow || !current || loaded !== current.path || menuOpen) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "hidden") { setSlideshow(false); return; }
      for (let offset = 1; offset < reel.length; offset++) {
        const candidate = reel[(index + offset) % reel.length];
        if (candidate.kind === "image") { useSelection.getState().select(candidate.id); return; }
      }
      setSlideshow(false);
    }, interval * 1000);
    return () => window.clearTimeout(timer);
  }, [slideshow, current, loaded, interval, index, reel, menuOpen]);

  // One bounded, low-priority neighbour request, only after the current photo is ready.
  useEffect(() => {
    const next = reel[(index + 1) % reel.length];
    if (!current || loaded !== current.path || !next || next === current || next.kind !== "image" || next.size > 24_000_000) return;
    const image = new Image();
    image.decoding = "async"; image.fetchPriority = "low";
    const timer = window.setTimeout(() => { image.src = originalUrl(next.path); }, 350);
    return () => { window.clearTimeout(timer); image.removeAttribute("src"); };
  }, [loaded, current, reel, index]);

  if (!current || !src) return null;
  return <div className={`viewer${fullscreen && quiet && !menuOpen ? " is-quiet" : ""}`} ref={root} tabIndex={-1}
    onPointerMove={event => { hoveringControls.current = Boolean((event.target as HTMLElement).closest(".viewer-chrome")); wake(); }}
    onPointerLeave={() => { hoveringControls.current = false; }}
    onPointerDown={event => { wake(); if (!(event.target as HTMLElement).closest("button,select,input")) root.current?.focus({ preventScroll: true }); }}
    onWheel={wake} onFocusCapture={wake}>
    <div className="viewer-frame">
      {current.kind === "image" ? <PhotoViewer key={current.path} src={src} name={current.fileName} onReady={onReady}
        memory={keepZoom ? memory.current : null} remember={remember} controlsHost={photoToolsHost} /> : <>
        {!playable && <img className="viewer-still" src={wholeThumbUrl(current.path, pixelsForUnits(420))} alt="" />}
        {playable && <video key={src} ref={video} className="viewer-media" src={src} autoPlay
          onPlay={() => report({ playing: true })} onPause={() => report({ playing: false })}
          onEnded={() => report({ playing: false })}
          onTimeUpdate={event => report({ position: event.currentTarget.currentTime })}
          onLoadedMetadata={event => report({ duration: event.currentTarget.duration, position: 0 })}
          onClick={toggle} />}
      </>}
      {info && <ViewerInfo item={current} />}
      {current.kind === "video" && picture === "none" && !ready && <div className="viewer-notice" role="status">
        <p>{copyStatus === "preparing" ? `${STRINGS.viewer.preparing} ${Math.round(copyFraction * 100)}%` : STRINGS.viewer.noPicture}</p>
        {copyStatus === "failed" && <button type="button" className="cv-btn cv-out" onClick={() => {
          void openInSystemPlayer(current.path).catch(useNotice.getState().report);
        }}>{STRINGS.viewer.playInWindows}</button>}
      </div>}
    </div>
    {thumbs && (fullscreen
      ? <ViewerFilmstrip items={reel} index={index} onNavigate={pauseSlideshow} />
      : filmstripHost && createPortal(<ViewerFilmstrip items={reel} index={index} onNavigate={pauseSlideshow} />, filmstripHost))}
    <ViewerControls fullscreen={fullscreen} onFullscreen={setFullscreen} close={close}
      step={delta => { setSlideshow(false); step(delta); }} count={count} index={index} name={current.fileName}
      thumbs={thumbs} setThumbs={setThumbs} info={info} setInfo={setInfo} keepZoom={keepZoom} setKeepZoom={setKeepZoom}
      slideshow={slideshow} setSlideshow={setSlideshow} interval={interval} setInterval={setIntervalSeconds}
      isPhoto={current.kind === "image"} onMenuOpen={setMenuOpen}
      dockHost={fullscreen ? fullscreenDock : shellDock} onPhotoToolsHost={setPhotoToolsHost} quiet={quiet} />
    <div className="viewer-fullscreen-dock" hidden={!fullscreen} ref={setFullscreenDock} />
  </div>;
}
