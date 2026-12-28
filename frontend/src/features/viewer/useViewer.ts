import { useCallback, useEffect, useRef } from "react";
import { originalUrl } from "../../services/media";
import { announceMedia } from "../../services/system";
import { usePlayable } from "../../store/playable";
import { usePlayback } from "../../store/playback";
import { useReel } from "../../store/useReel";
import { useUi } from "../../store/ui";
import { useWindow } from "../../store/window";
import type { MediaItem } from "../../types/media";
import { useVideoPicture } from "./usePicture";
import { useViewerKeys } from "./useViewerKeys";

/** El archivo abierto, de dónde se lee, y sus teclas. */
export function useViewer(step: (delta: number) => void) {
  const setView = useUi((s) => s.setView);
  const { current, index, items } = useReel();
  const count = items.length;
  const toEdge = useCallback((way: 1 | -1) => step(way === 1 ? count - 1 - index : -index), [count, index, step]);
  const source = useSource(current);
  const close = useCallback(() => setView("library"), [setView]);

  useViewerKeys({
    step, toEdge, close, isVideo: current?.kind === "video",
    fullscreen: useWindow((s) => s.fullscreen),
    setFullscreen: useWindow((s) => s.setFullscreen),
    toggle: usePlayback((s) => s.toggle),
    volume: usePlayback((s) => s.volume),
    setVolume: usePlayback((s) => s.setVolume),
    toggleMute: usePlayback((s) => s.toggleMute),
  });

  const playing = current?.kind === "video" ? current.fileName : null;
  useEffect(() => (playing === null ? undefined : announceMedia(playing, step)), [playing, step]);

  /* El archivo puede desaparecer con el visor abierto: al filtrar, o al
   * empezar otro escaneo. */
  useEffect(() => {
    if (current === undefined) setView("library");
  }, [current, setView]);

  return { current, source, close };
}

/** El original, o la copia convertida cuando WebView2 no sabe pintarlo.
 * También engancha el `<video>` a la barra de abajo. */
function useSource(current: MediaItem | undefined) {
  const video = useRef<HTMLVideoElement>(null);
  const attach = usePlayback((s) => s.attach);
  const copy = usePlayable((s) => (s.status === "ready" && s.path === current?.path ? s.copy : null));
  const ensureCopy = usePlayable((s) => s.ensure);
  const resetCopy = usePlayable((s) => s.reset);
  const path = current?.path;
  const picture = useVideoPicture(path, current?.kind);

  const playable = current?.kind !== "video" || picture === "ok" || copy !== null;
  const slow = picture === "slow";
  const waiting = (slow || picture === "none") && copy === null;
  const file = copy ?? path;
  const src = file === undefined ? undefined : originalUrl(file);

  useEffect(() => {
    attach(video.current);
    return () => attach(null);
  }, [attach, playable, src]);

  useEffect(() => {
    if (path !== undefined && picture === "none") ensureCopy(path);
  }, [ensureCopy, path, picture]);

  useEffect(() => () => resetCopy(), [path, resetCopy]);

  return src === undefined ? undefined : { src, video, playable, waiting, slow };
}
