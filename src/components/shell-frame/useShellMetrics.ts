import { useEffect, useState, type RefObject } from "react";
import { GEOMETRY, type Geometry, type ShellMetrics } from "./geometry";

export type MeasuredShell = ShellMetrics & { dpr: number };

/** La sonda hereda del shell: incluye las métricas locales de cada modo. */
function measureGeometry(container: HTMLElement): Geometry {
  const probe = document.createElement("div");
  Object.assign(probe.style, { position: "absolute", visibility: "hidden", pointerEvents: "none" });
  container.appendChild(probe);
  try {
    return Object.fromEntries(GEOMETRY.map(token => {
      probe.style.height = `var(${token})`;
      return [token, Number.parseFloat(getComputedStyle(probe).height) || 0];
    })) as Geometry;
  } finally {
    probe.remove();
  }
}

function same(a: MeasuredShell | null, b: MeasuredShell): boolean {
  return a !== null && a.w === b.w && a.h === b.h && a.dpr === b.dpr
    && GEOMETRY.every(key => a.geo[key] === b.geo[key]);
}

export function useShellMetrics(ref: RefObject<HTMLElement | null>): MeasuredShell | null {
  const [metrics, setMetrics] = useState<MeasuredShell | null>(null);
  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    let pending = 0;
    const read = () => {
      if (pending) return;
      // Medir fuera del callback de ResizeObserver evita bucles de layout.
      pending = requestAnimationFrame(() => {
        pending = 0;
        const box = container.getBoundingClientRect();
        const next = { w: box.width, h: box.height, geo: measureGeometry(container),
          dpr: window.devicePixelRatio || 1 };
        setMetrics(previous => same(previous, next) ? previous : next);
      });
    };
    const resize = new ResizeObserver(read);
    resize.observe(container);
    const styles = new MutationObserver(read);
    styles.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    styles.observe(container, { attributes: true, attributeFilter: ["style", "data-mode"] });
    // Cambiar de monitor puede cambiar DPR sin cambiar el tamaño CSS.
    let resolution: MediaQueryList | undefined;
    const onResolution = () => { watchResolution(); read(); };
    function watchResolution() {
      resolution?.removeEventListener("change", onResolution);
      resolution = window.matchMedia?.(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      resolution?.addEventListener("change", onResolution);
    }
    watchResolution();
    window.addEventListener("resize", read);
    read();
    return () => {
      resize.disconnect();
      styles.disconnect();
      resolution?.removeEventListener("change", onResolution);
      window.removeEventListener("resize", read);
      if (pending) cancelAnimationFrame(pending);
    };
  }, [ref]);
  return metrics;
}
