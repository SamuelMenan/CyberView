import { useEffect, useMemo, useRef, type RefObject } from "react";

import { notePlace, placeOf } from "../../services/memory";
import { say } from "../../store/osd";
import { formatDuration, STRINGS } from "../../strings";
import type { MediaItem } from "../../types/media";

/** Un vídeo dejado a medias sigue por donde iba. */
export function usePlace(video: RefObject<HTMLVideoElement | null>, { fileName, size, modified }: MediaItem) {
  const key = `${fileName}|${size}|${modified}`;
  const last = useRef({ at: 0, of: 0 });

  /* Al irse, no a cada momento: son varias escrituras por segundo. */
  useEffect(() => {
    const save = () => {
      const { at, of } = last.current;
      if (of > 0) notePlace(key, at, of);
    };
    window.addEventListener("pagehide", save);
    return () => { window.removeEventListener("pagehide", save); save(); };
  }, [key]);

  return useMemo(() => ({
    /** Con las medidas ya sabidas, salta a donde se quedó. */
    resume: () => {
      const element = video.current;
      const at = placeOf(key);
      if (!element || at === null || last.current.of > 0 || at >= element.duration) return;
      element.currentTime = at;
      say(`${STRINGS.osd.resumed} ${formatDuration(at)}`);
    },
    track: (at: number, of: number) => { if (Number.isFinite(of)) last.current = { at, of }; },
  }), [key, video]);
}
