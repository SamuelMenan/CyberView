import { useEffect, useState } from "react";

/** Más de esto entre dos avisos seguidos es ir deprisa, en alturas de pantalla. */
const FAST = 0.12;
const STAY_MS = 700;

/** Por qué día se va al recorrer deprisa la galería, junto a la barra. */
export default function ScrollDay({ scroll, dayAt }: {
  scroll: HTMLElement | null;
  /** El día que hay arriba del todo a esa altura. */
  dayAt: (offset: number) => string | null;
}) {
  const [shown, setShown] = useState<{ day: string; at: number } | null>(null);
  useEffect(() => {
    if (!scroll) return;
    let last = scroll.scrollTop;
    let timer = 0;
    let going = false;
    const onScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = scroll;
      going ||= Math.abs(scrollTop - last) > clientHeight * FAST;
      last = scrollTop;
      if (!going) return;
      const day = dayAt(scrollTop);
      const at = scrollTop / Math.max(1, scrollHeight - clientHeight);
      setShown(day === null ? null : { day, at });
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { going = false; setShown(null); }, STAY_MS);
    };
    scroll.addEventListener("scroll", onScroll, { passive: true });
    return () => { scroll.removeEventListener("scroll", onScroll); window.clearTimeout(timer); };
  }, [scroll, dayAt]);
  if (!shown) return null;
  return <div className="library-when" aria-hidden="true" style={{ top: `${8 + shown.at * 80}%` }}>{shown.day}</div>;
}
