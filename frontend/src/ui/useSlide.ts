import { useLayoutEffect, type RefObject } from "react";
import { play } from "../utils/motion";
import { useLeave } from "./useLeave";

/* La franja se mueve entera y su recorte la acompaña a la inversa: nunca
 * asoma fuera de su hueco, aunque por debajo no haya nada que la tape. */
const HIDDEN: Keyframe = { transform: "translateY(100%)", clipPath: "inset(0 0 100% 0)" };
const SHOWN: Keyframe = { transform: "translateY(0)", clipPath: "inset(0 0 0% 0)" };

const shell = (element: HTMLElement) => element.closest<HTMLElement>(".casing-body");

/** Una franja que sube desde el borde de abajo de su hueco y vuelve a él. */
export function useSlide(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    if (ref.current) play(ref.current, [HIDDEN, SHOWN], "move");
  }, [ref]);
  useLeave(ref, { host: shell, frames: [SHOWN, HIDDEN], spring: "move" });
}
