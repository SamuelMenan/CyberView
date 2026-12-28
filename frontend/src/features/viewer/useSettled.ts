import { useEffect, useRef, useState } from "react";

/** Dos pasos más seguidos que esto son pasar de largo. */
const HURRY_MS = 220;
const STILL_MS = 130;

/** `false` mientras se pasa deprisa: leer enteras las fotos que se saltan
 * retrasaría la única que importa. Un paso suelto no espera nada. */
export function useSettled(index: number): boolean {
  const last = useRef({ index, at: 0, hurried: false });
  if (last.current.index !== index) {
    const now = performance.now();
    last.current = { index, at: now, hurried: now - last.current.at < HURRY_MS };
  }
  const { hurried } = last.current;
  const [still, setStill] = useState<number | null>(null);
  useEffect(() => {
    if (!hurried) return;
    const timer = setTimeout(() => setStill(index), STILL_MS);
    return () => clearTimeout(timer);
  }, [index, hurried]);
  return !hurried || still === index;
}
