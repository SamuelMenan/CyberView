import { useEffect, useRef } from "react";
import { originalUrl } from "../../services/media";
import { copyUrl, MAX_THUMB } from "../../services/thumbs";
import type { MediaItem } from "../../types/media";

const MAX_BYTES = 24_000_000;
const DELAY_MS = 60;
/** Cuántas copias medianas se adelantan hacia donde se va. Son 0,7 MB cada una. */
const COPIES = 3;

/** Con la foto actual ya puesta, deja listas las copias de las siguientes y de la
 * de detrás, y después la siguiente entera. «Siguiente» es hacia donde se venía
 * pasando. */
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
    const queue = preloadOrder(reel, index, way.current);

    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = "low";
    const load = () => {
      const next = queue.shift();
      if (next !== undefined) image.src = next;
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

/** Las direcciones que conviene tener, por orden. */
export function preloadOrder(reel: MediaItem[], index: number, way: number): string[] {
  const at = (delta: number) => reel[(((index + delta * way) % reel.length) + reel.length) % reel.length];
  const near = [...Array.from({ length: COPIES }, (_, step) => at(step + 1)), at(-1)];
  const photos = [...new Set(near)].filter((item) => item !== reel[index] && item.kind === "image");
  const next = photos.find((item) => item === at(1) && item.size <= MAX_BYTES);
  return [...photos.map((item) => copyUrl(item.path, MAX_THUMB)), ...(next ? [originalUrl(next.path)] : [])];
}
