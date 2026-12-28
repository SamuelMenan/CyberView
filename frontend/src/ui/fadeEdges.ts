/* Una lista que sigue se apaga hacia el borde en vez de cortarse
 * (`.cv-edges` en `chrome.css`). Aquí solo se dice hacia dónde sigue.
 *
 * Con `scroll-timeline` no haría falta código, pero cuando la lista deja
 * de tener qué desplazar Edge deja el último borde pintado. */

/** Para el `ref` de lo que se desplaza; el borde lo pinta su padre. */
export function fadeEdges(scroller: HTMLElement | null): (() => void) | undefined {
  const host = scroller?.parentElement;
  if (!scroller || !host) return;
  const look = () => {
    const below = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
    host.toggleAttribute("data-above", scroller.scrollTop > 1);
    host.toggleAttribute("data-below", below > 1);
  };
  look();
  scroller.addEventListener("scroll", look, { passive: true });
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(look);
  for (const element of [scroller, ...scroller.children]) sizes?.observe(element);
  return () => {
    scroller.removeEventListener("scroll", look);
    sizes?.disconnect();
    host.removeAttribute("data-above");
    host.removeAttribute("data-below");
  };
}

/** Lo mismo desde la pista de una lista larga, que es su único hijo. */
export const fadeRunway = (runway: HTMLElement | null) => fadeEdges(runway?.parentElement ?? null);
