/* Qué puede hacer ahora la barra de abajo. Lo que no se puede hacer no
 * viene, y su botón sale apagado. */

import { useMemo } from "react";

import type { TransportControls } from "../shell/transport/TransportBar";
import { usePlayable } from "../store/playable";
import { SKIP_SECONDS, usePlayback } from "../store/playback";
import { useReel } from "../store/useReel";

export function useTransport(): TransportControls {
  const { step, canStep, current } = useReel();
  const turns = current?.turns ?? 0;
  const preparing = usePlayable((s) => s.status === "preparing");
  const { active, source, duration, playing, volume, muted, toggle, stop, skip, seekTo, setVolume, toggleMute } = usePlayback();
  const live = active && !preparing;

  /* Pasar de archivo vale siempre, también con una foto delante: son los
   * únicos mandos que un programa de fotos usa casi todo el tiempo. */
  const files = useMemo(
    () => (canStep ? { previous: () => step(-1), next: () => step(1) } : undefined),
    [canStep, step],
  );
  const playback = useMemo(
    () => (live
      ? { playing, toggle, stop, rewind: () => skip(-SKIP_SECONDS), forward: () => skip(SKIP_SECONDS), seek: seekTo, film: { src: source, turns, duration } }
      : undefined),
    [duration, live, playing, seekTo, skip, source, stop, toggle, turns],
  );
  /* El volumen es del aparato, no del vídeo: se puede dejar puesto antes. */
  const sound = useMemo(
    () => ({ volume, muted, setVolume, toggleMute }),
    [muted, setVolume, toggleMute, volume],
  );
  return { files, playback, sound };
}
