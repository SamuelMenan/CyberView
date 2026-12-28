import { useEffect, useRef } from "react";
import { originalUrl } from "../../services/media";
import type { MediaItem } from "../../types/media";

const MAX_BYTES = 24_000_000;
const DELAY_MS = 350;

/** Deja lista la foto siguiente en cuanto se ve la actual, y después la de
 * detrás. «Siguiente» es hacia donde se venía pasando. */
export function usePreloadNext(reel: MediaItem[], index: number, loaded: string | null): void {
  const before = useRef(index);
  const way = useRef(1);
  if (before.current !== index) {
    const delta = index - before.current;
    /* Del último al primero también es avanzar. */
    way.current = Math.abs(delta) > reel.length / 2 ? -Math.sign(delta) : Math.sign(delta);
    before.current = index;
  }
  useEffect(() => {
    const current = reel[index];
    if (!current || loaded !== current.path) return;
    const at = (delta: number) => reel[(index + delta + reel.length) % reel.length];
    const queue = [...new Set([at(way.current), at(-way.current)])]
      .filter((item) => item !== current && item.kind === "image" && item.size <= MAX_BYTES);

    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = "low";
    const load = () => {
      const next = queue.shift();
      if (next) image.src = originalUrl(next.path);
    };
    image.onload = load;
    image.onerror = load;
    const timer = window.setTimeout(load, DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      image.onload = image.onerror = null;
      image.removeAttribute("src");
    };
  }, [loaded, reel, index]);
}
