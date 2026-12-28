import { useCallback, useRef } from "react";

import { usePlayback } from "../../store/playback";
import { useSelection } from "../../store/selection";
import { useSettings } from "../../store/settings";
import type { MediaItem } from "../../types/media";

export interface Mode { continuous: boolean; shuffle: boolean; repeat: boolean }

/** Qué vídeo va después: `"again"` es el mismo, y `null`, ninguno.
 *
 * `seen` son los que ya han salido: a sorteo no se repite uno hasta que han
 * salido todos. */
export function afterVideo(reel: MediaItem[], index: number, { continuous, shuffle, repeat }: Mode,
  seen: ReadonlySet<string>, random = Math.random): MediaItem | "again" | null {
  if (!continuous) return repeat ? "again" : null;
  const others = reel.filter(({ kind }, at) => kind === "video" && at !== index);
  if (others.length === 0) return repeat ? "again" : null;
  if (shuffle) {
    const fresh = others.filter(({ id }) => !seen.has(id));
    const from = fresh.length > 0 ? fresh : repeat ? others : [];
    return from[Math.floor(random() * from.length)] ?? null;
  }
  return reel.slice(index + 1).find(({ kind }) => kind === "video") ?? (repeat ? others[0] : null);
}

/** Lo que pasa cuando se acaba un vídeo, según el menú Play. */
export function useContinuation(reel: MediaItem[], index: number): () => void {
  const seen = useRef(new Set<string>());
  return useCallback(() => {
    const current = reel[index];
    if (!current) return;
    seen.current.add(current.id);
    const next = afterVideo(reel, index, useSettings.getState(), seen.current);
    if (next === null) return;
    if (next === "again") return usePlayback.getState().restart();
    /* La vuelta completa: vuelven a valer todos. */
    if (seen.current.has(next.id)) seen.current.clear();
    useSelection.getState().select(next.id);
  }, [reel, index]);
}
