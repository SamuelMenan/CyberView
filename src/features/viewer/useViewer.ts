import { useCallback, useEffect, useRef } from "react";
import { useVideoPicture } from "../../hooks/usePicture";
import { useReel } from "../../hooks/useReel";
import { originalUrl } from "../../services/media";
import { usePlayback } from "../../store/playback";
import { usePlayable } from "../../store/playable";
import { useUi } from "../../store/ui";
import { useWindow } from "../../store/window";
import { useViewerKeys } from "./useViewerKeys";

/** Selección, fuente reproducible y conexión con el transporte del shell. */
export function useViewer(onNavigate?: () => void) {
  const setView = useUi((s) => s.setView);

  const { items: reel, index, current, step } = useReel();

  const attach = usePlayback((s) => s.attach);
  const report = usePlayback((s) => s.report);
  const toggle = usePlayback((s) => s.toggle);
  const volume = usePlayback((s) => s.volume);
  const setVolume = usePlayback((s) => s.setVolume);
  const toggleMute = usePlayback((s) => s.toggleMute);
  const video = useRef<HTMLVideoElement>(null);

  const picture = useVideoPicture(current?.path, current?.kind);

  const copyFor = usePlayable((s) => s.path);
  const copyStatus = usePlayable((s) => s.status);
  const copyFraction = usePlayable((s) => s.fraction);
  const copyPath = usePlayable((s) => s.copy);
  const ensureCopy = usePlayable((s) => s.ensure);
  const resetCopy = usePlayable((s) => s.reset);

  const ready =
    current !== undefined &&
    copyStatus === "ready" &&
    copyFor === current.path &&
    copyPath !== null;
  const source = ready && copyPath !== null ? copyPath : current?.path;
  const src = source === undefined ? undefined : originalUrl(source);

  const playable =
    current !== undefined && (current.kind !== "video" || picture === "ok" || ready);

  const fullscreen = useWindow((s) => s.fullscreen);
  const setFullscreen = useWindow((s) => s.setFullscreen);

  const close = useCallback(() => setView("library"), [setView]);
  const navigate = useCallback((delta: number) => { onNavigate?.(); step(delta); }, [onNavigate, step]);

  useEffect(() => {
    attach(video.current);
    return () => attach(null);
  }, [attach, playable, src]);

  useViewerKeys({ close, fullscreen, setFullscreen, step: navigate, toggle, setVolume, toggleMute, volume, isVideo: current?.kind === "video" });

  useEffect(() => {
    if (current !== undefined && picture === "none") ensureCopy(current.path);
  }, [current, ensureCopy, picture]);

  useEffect(() => {
    return () => resetCopy();
  }, [current?.path, resetCopy]);

  useEffect(() => {
    if (current === undefined) setView("library");
  }, [current, setView]);


  return { current, reel, step, count: reel.length, index, picture, ready, playable, src, video,
    report, toggle, copyStatus, copyFraction, fullscreen, setFullscreen, close };
}
