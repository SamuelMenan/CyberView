/* Ctrl y la rueda cambian el tamaño de las miniaturas, como en el Explorador. */

import { useRef, type WheelEvent } from "react";

import { THUMB_STEPS } from "../../services/thumbs";
import { useSettings } from "../../store/settings";

/** Un gesto son muchos avisos seguidos: vale uno. */
const PAUSE_MS = 180;

export function useWheelSize() {
  const last = useRef(-Infinity);
  return ({ ctrlKey, deltaY, timeStamp }: WheelEvent) => {
    if (!ctrlKey || deltaY === 0 || timeStamp - last.current < PAUSE_MS) return;
    const { thumbStep, setThumbStep } = useSettings.getState();
    const next = THUMB_STEPS[THUMB_STEPS.indexOf(thumbStep) + (deltaY < 0 ? 1 : -1)];
    if (next === undefined) return;
    last.current = timeStamp;
    setThumbStep(next);
  };
}
