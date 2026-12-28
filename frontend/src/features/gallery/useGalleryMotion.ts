/* La galería en movimiento: la ola al abrirla y el ir y venir de la foto. */
import { useLayoutEffect, useRef, type RefObject } from "react";
import { useUi } from "../../store/ui";
import { useLeave } from "../../ui/useLeave";
import { canMove, play } from "../../utils/motion";
import { land, noteOpening, showShot, takeLeaving } from "../shared/flight";

/** De una celda a la siguiente, y lo más que espera la última. */
const WAVE_STEP_MS = 14;
const WAVE_MAX_MS = 240;
/** Fotogramas que se espera a que la galería recupere su posición. */
const PATIENCE = 14;

const cellOf = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`.cell[data-id="${CSS.escape(id)}"]`);

/** Llamar al abrir: apunta de qué hueco sale la foto. */
export function leaveFrom(root: HTMLElement | null, id: string): void {
  noteOpening(id, root && cellOf(root, id));
}

/** @param show Qué se está enseñando: al cambiar, entra otra ola.
 *  @param ready Ya hay celdas en la página. */
export function useGalleryMotion(root: RefObject<HTMLElement | null>, show: string, ready: boolean): void {
  const returning = useRef(false);

  /* Al volver del visor, la foto baja a su celda. */
  useLayoutEffect(() => {
    const gallery = root.current;
    const host = gallery?.parentElement;
    const shot = takeLeaving();
    if (!gallery || !host || !shot) return;
    returning.current = true;
    const box = showShot(host, shot, host.getBoundingClientRect());
    play(gallery, [{ opacity: 0 }, { opacity: 1 }], "move");
    let last = NaN, tries = 0;
    const look = () => {
      const cell = root.current && cellOf(root.current, shot.id);
      const top = cell ? cell.getBoundingClientRect().top : NaN;
      if (top === last) land(box, shot, cell);
      else if ((tries += 1) > PATIENCE) land(box, shot, null);
      else { last = top; requestAnimationFrame(look); }
    };
    requestAnimationFrame(look);
  }, [root]);

  /* Al abrirla o cambiar de filtro entra en ola. Al volver de una foto no:
   * la galería ya estaba ahí. */
  useLayoutEffect(() => {
    if (!ready || !root.current) return;
    if (returning.current) { returning.current = false; return; }
    if (!canMove()) return;
    const view = root.current.getBoundingClientRect();
    [...root.current.querySelectorAll(".cell")]
      .filter((cell) => { const { top, bottom } = cell.getBoundingClientRect(); return bottom > view.top && top < view.bottom; })
      .forEach((cell, index) => play(cell, [
        { opacity: 0, transform: "translateY(16px) scale(0.94)" },
        { opacity: 1, offset: 0.5 },
        { opacity: 1, transform: "none" },
      ], "move", Math.min(index * WAVE_STEP_MS, WAVE_MAX_MS)));
  }, [root, show, ready]);

  /* Al abrir una foto se apaga por debajo de ella. */
  useLeave(root, {
    host: (element) => element.parentElement,
    frames: [{ opacity: 1 }, { opacity: 0 }],
    spring: "move",
    where: "under",
    when: () => useUi.getState().view === "viewer",
    adjust: (copy) => {
      const id = useUi.getState().libraryScroll?.selectedId;
      if (id) cellOf(copy, id)?.querySelector(".cell-well")?.setAttribute("data-awaiting", "");
    },
  });
}
