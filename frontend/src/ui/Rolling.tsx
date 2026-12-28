import { useLayoutEffect, useRef } from "react";
import { play } from "../utils/motion";

/** Más deprisa que esto no rueda: las cifras no llegarían a verse. */
const RUSH_MS = 250;

/** Un número que rueda: al cambiar, solo entran las cifras que cambian.
 * Contadas desde la derecha, para que al pasar de 99 a 100 no salten todas. */
export default function Rolling({ value }: { value: string | number }) {
  const text = String(value);
  const root = useRef<HTMLSpanElement>(null);
  const before = useRef({ text, at: 0 });
  useLayoutEffect(() => {
    const last = before.current;
    if (last.text === text) return;
    const now = performance.now();
    before.current = { text, at: now };
    if (now - last.at < RUSH_MS) return;
    [...(root.current?.children ?? [])].forEach((digit, index) => {
      if (last.text.charAt(last.text.length - text.length + index) !== text[index]) {
        play(digit, [{ opacity: 0, transform: "translateY(70%)" }, { opacity: 1, transform: "none" }], "move");
      }
    });
  }, [text]);
  return <span className="cv-rolling" ref={root}>{[...text].map((digit, index) => <span key={text.length - index}>{digit}</span>)}</span>;
}
