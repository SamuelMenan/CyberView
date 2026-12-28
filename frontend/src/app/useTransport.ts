/* Qué puede hacer ahora la barra de abajo. Lo que no se puede hacer no
 * viene, y su botón sale apagado. */

import { useMemo } from "react";

import type { TransportControls } from "../shell/transport/TransportBar";
import { usePlayable } from "../store/playable";
import { SKIP_SECONDS, usePlayback } from "../store/playback";
import { useReel } from "../store/useReel";
import { formatDuration } from "../strings";

const timeAt = (fraction: number) => formatDuration(fraction * usePlayback.getState().duration);

export function useTransport(): TransportControls {
  const { step, canStep } = useReel();
  const preparing = usePlayable((s) => s.status === "preparing");
  const { active, playing, volume, muted, toggle, stop, skip, seekTo, setVolume, toggleMute } = usePlayback();
  const live = active && !preparing;

  /* Pasar de archivo vale siempre, también con una foto delante: son los
   * únicos mandos que un programa de fotos usa casi todo el tiempo. */
  const files = useMemo(
    () => (canStep ? { previous: () => step(-1), next: () => step(1) } : undefined),
    [canStep, step],
  );
  const playback = useMemo(
    () => (live
      ? { playing, toggle, stop, rewind: () => skip(-SKIP_SECONDS), forward: () => skip(SKIP_SECONDS), seek: seekTo, timeAt }
      : undefined),
    [live, playing, seekTo, skip, stop, toggle],
  );
  const sound = useMemo(
    () => (live ? { volume, muted, setVolume, toggleMute } : undefined),
    [live, muted, setVolume, toggleMute, volume],
  );
  return { files, playback, sound };
}
