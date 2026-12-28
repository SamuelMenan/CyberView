import { useCallback, useEffect, useState } from "react";

import { notePace, readPace } from "../../services/memory";
import { keepScreenOn } from "../../services/system";
import { useSelection } from "../../store/selection";
import { useSettings } from "../../store/settings";
import type { MediaItem } from "../../types/media";

/** El pase de fotos. Espera a que cada foto esté en pantalla antes de
 * contar, se salta los vídeos y se para si nadie está mirando. */
/** Segundos por foto. */
export const INTERVALS: readonly number[] = [3, 5, 10];

export function useSlideshow({ reel, index, loaded, paused }: {
  reel: MediaItem[];
  index: number;
  /** La ruta de la foto que ya se ve. */
  loaded: string | null;
  /** Con un menú abierto: el pase espera, no se corta. */
  paused: boolean;
}) {
  const [on, setOn] = useState(false);
  const [interval, setPace] = useState(() => readPace(INTERVALS, 5));
  const setInterval = useCallback((seconds: number) => { setPace(seconds); notePace(seconds); }, []);
  const stop = useCallback(() => setOn(false), []);
  const toggle = useCallback(() => setOn((was) => !was), []);
  const current = reel[index];

  useEffect(() => (on ? keepScreenOn() : undefined), [on]);

  useEffect(() => {
    if (!on) return;
    /* En captura: Escape corta el pase sin cerrar el visor. */
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || paused) return;
      event.preventDefault();
      setOn(false);
    };
    document.addEventListener("keydown", escape, true);
    return () => document.removeEventListener("keydown", escape, true);
  }, [on, paused]);

  useEffect(() => {
    if (current?.kind === "video") setOn(false);
    if (!on || !current || loaded !== current.path || paused) return;
    const timer = window.setTimeout(() => {
      const next = document.visibilityState === "hidden" ? undefined : nextPhoto(reel, index, useSettings.getState().shuffle);
      if (next) useSelection.getState().select(next.id);
      else setOn(false);
    }, interval * 1000);
    return () => window.clearTimeout(timer);
  }, [on, current, loaded, interval, index, reel, paused]);

  return { on, stop, toggle, interval, setInterval };
}

function nextPhoto(reel: MediaItem[], index: number, shuffle: boolean): MediaItem | undefined {
  if (shuffle) {
    const others = reel.filter(({ kind }, at) => kind === "image" && at !== index);
    return others[Math.floor(Math.random() * others.length)];
  }
  for (let offset = 1; offset < reel.length; offset++) {
    const candidate = reel[(index + offset) % reel.length];
    if (candidate.kind === "image") return candidate;
  }
  return undefined;
}
