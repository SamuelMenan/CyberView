import { useEffect } from "react";
import { originalUrl } from "../../services/media";
import type { MediaItem } from "../../types/media";

const MAX_BYTES = 24_000_000;
const DELAY_MS = 350;

/** Adelanta una sola foto, la siguiente, y solo cuando la actual ya se ve:
 * antes le quitaría disco a la que se está esperando. */
export function usePreloadNext(reel: MediaItem[], index: number, loaded: string | null): void {
  useEffect(() => {
    const current = reel[index];
    const next = reel[(index + 1) % reel.length];
    if (!current || loaded !== current.path || !next || next === current) return;
    if (next.kind !== "image" || next.size > MAX_BYTES) return;
    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = "low";
    const timer = window.setTimeout(() => { image.src = originalUrl(next.path); }, DELAY_MS);
    return () => { window.clearTimeout(timer); image.removeAttribute("src"); };
  }, [loaded, reel, index]);
}
