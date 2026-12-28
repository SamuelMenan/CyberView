import { useLayoutEffect, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import type { CasingSize } from "./silhouette";

export type MeasuredCasing = CasingSize & { dpr: number };

/** Lo que vale una unidad de diseño. Lo escribe `startup.ts` al arrancar. */
function currentUnit(): number {
  return Number(document.documentElement.style.getPropertyValue("--cv-scale")) || 1;
}

const same = (a: MeasuredCasing, b: MeasuredCasing) =>
  a.width === b.width && a.height === b.height && a.unit === b.unit && a.dpr === b.dpr;

/**
 * El tamaño de la ventana, que es lo único que se mide: el resto de la
 * carcasa se calcula a partir de él.
 *
 * Los huecos cambian en el mismo fotograma que la ventana. Es seguro
 * hacerlo dentro del observador porque el tamaño de la carcasa no depende
 * de nada de lo que lleva dentro.
 */
export function useCasingSize(ref: RefObject<HTMLElement | null>): MeasuredCasing {
  const [size, setSize] = useState<MeasuredCasing>(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    unit: currentUnit(),
    dpr: window.devicePixelRatio || 1,
  }));

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => {
      const { width, height } = element.getBoundingClientRect();
      const next = { width, height, unit: currentUnit(), dpr: window.devicePixelRatio || 1 };
      setSize((previous) => (same(previous, next) ? previous : next));
    };
    read();

    const resize = new ResizeObserver(() => flushSync(read));
    resize.observe(element);
    const scale = new MutationObserver(read);
    scale.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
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
      scale.disconnect();
      density?.removeEventListener("change", watchDensity);
      window.removeEventListener("resize", read);
    };
  }, [ref]);

  return size;
}
