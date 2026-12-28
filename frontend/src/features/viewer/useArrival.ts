/* Cómo llega cada archivo al visor: el primero crece desde su miniatura y
 * los demás empujan al anterior, en la dirección en que se avanza. */
import { useLayoutEffect, useRef, type RefObject } from "react";
import { dropAfter, ghostBox, play } from "../../utils/motion";
import { containedRect, showShot, takeLeaving, takeOpening } from "../shared/flight";

/** Con la flecha mantenida no se anima: se pasaría la vida deslizando. */
const RUSH_MS = 140;
/** La franja negra entre una foto y la siguiente. */
const GAP = 24;

/** Lo más que se espera a que un vídeo enseñe algo. */
const FIRST_FRAME_MS = 1500;

const MEDIA = ".photo-viewer, .video-viewer";

export function useArrival(root: RefObject<HTMLElement | null>, { id, index, count }: {
  id: string | undefined; index: number; count: number;
}): void {
  const before = useRef<{ id: string; index: number } | null>(null);
  const lastStep = useRef(0);

  useLayoutEffect(() => {
    const viewer = root.current;
    const frame = viewer?.querySelector<HTMLElement>(".viewer-frame");
    if (!viewer || !frame || id === undefined) return;
    const previous = before.current;
    before.current = { id, index };
    if (previous?.id === id) return;
    const media = frame.querySelector<HTMLElement>(MEDIA);
    const bounds = frame.getBoundingClientRect();
    if (!media || bounds.width === 0) return;

    if (previous === null) {
      const opening = takeOpening(id);
      if (!opening) return;
      const from = opening.rect;
      const target = containedRect(bounds, from.width / from.height);
      const scale = from.width / target.width;
      const start = `translate(${from.left - bounds.left - (target.left - bounds.left) * scale}px, ${from.top - bounds.top - (target.top - bounds.top) * scale}px) scale(${scale})`;
      /* Antes de moverla: la caja de la miniatura se mide aquí. */
      const box = opening.still && ghostBox(media, bounds);
      const landed = play(media, [
        { transform: start, transformOrigin: "0 0" },
        { transform: "none", transformOrigin: "0 0" },
      ], "wide")?.finished.catch(() => {});
      if (box && opening.still) {
        /* Por encima: muchos vídeos empiezan en negro. */
        opening.still.className = "viewer-still";
        box.append(opening.still);
        const started = new Promise((done) => {
          media.addEventListener("playing", done, { once: true, capture: true });
          setTimeout(done, FIRST_FRAME_MS);
        });
        void Promise.all([landed, started]).then(() => dropAfter(box, play(box, [{ opacity: 1 }, { opacity: 0 }], "press")));
      }
      /* La galería se ve apagarse por debajo. */
      play(viewer, [{ backgroundColor: "transparent" }, { backgroundColor: getComputedStyle(viewer).backgroundColor }], "move");
      for (const chrome of viewer.querySelectorAll(".viewer-controls, .viewer-stage-options")) {
        play(chrome, [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], "wide");
      }
      return;
    }

    for (const ghost of frame.querySelectorAll("[data-ghost]")) ghost.remove();
    const shot = takeLeaving();
    const now = performance.now();
    const rushed = now - lastStep.current < RUSH_MS;
    lastStep.current = now;
    if (!shot || rushed) return;

    /* Del último al primero también se avanza. */
    const jump = index - previous.index;
    const way = Math.abs(jump) === count - 1 && count > 2 ? -Math.sign(jump) : Math.sign(jump) || 1;
    /* Si la anterior aún venía de camino, esta sigue pegada a ella. */
    const start = shot.offset + way * (bounds.width + GAP);
    const box = showShot(frame, shot, bounds);
    box.style.overflow = "visible";
    dropAfter(box, play(box, [{ transform: "none" }, { transform: `translateX(${-start}px)` }], "move"));
    play(media, [{ transform: `translateX(${start}px)` }, { transform: "none" }], "move");
  }, [root, id, index, count]);
}

