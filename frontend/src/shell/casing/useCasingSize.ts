import { useLayoutEffect, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { useWindow } from "../../store/window";
import type { CasingSize } from "./silhouette";

export type MeasuredCasing = CasingSize & { dpr: number };
type Box = Omit<MeasuredCasing, "unit">;

const same = (a: Box, b: Box) =>
  a.width === b.width && a.height === b.height && a.dpr === b.dpr;

/* Minimizada, Windows la deja en 160×28. No es un tamaño que dibujar: al
 * reabrirla se veía rehacer el aparato entero desde esa miniatura. */
const isMinimized = (width: number, height: number) => width < 200 || height < 120;

/**
 * El tamaño de la ventana, que es lo único que se mide: el resto de la
 * carcasa se calcula a partir de él.
 *
 * Los huecos cambian en el mismo fotograma que la ventana. Es seguro
 * hacerlo dentro del observador porque el tamaño de la carcasa no depende
 * de nada de lo que lleva dentro.
 */
export function useCasingSize(ref: RefObject<HTMLElement | null>): MeasuredCasing {
  const unit = useWindow((s) => s.scale);
  const [size, setSize] = useState<Box>(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
  }));

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => {
      const { width, height } = element.getBoundingClientRect();
      if (isMinimized(width, height)) return;
      const next = { width, height, dpr: window.devicePixelRatio || 1 };
      setSize((previous) => (same(previous, next) ? previous : next));
    };
    read();

    const resize = new ResizeObserver(() => flushSync(read));
    resize.observe(element);
    /* Cambiar de monitor puede cambiar la densidad sin cambiar el tamaño. */
    let density: MediaQueryList | undefined;
    const watchDensity = () => {
      density?.removeEventListener("change", watchDensity);
      density = window.matchMedia?.(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      density?.addEventListener("change", watchDensity);
      read();
    };
    watchDensity();
    window.addEventListener("resize", read);
    return () => {
      resize.disconnect();
      density?.removeEventListener("change", watchDensity);
      window.removeEventListener("resize", read);
    };
  }, [ref]);

  return { ...size, unit };
}
