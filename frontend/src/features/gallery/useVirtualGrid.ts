import { useEffect, useMemo, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { pixelsFor, type ThumbStep } from "../../services/thumbs";
import { du } from "../../utils/metrics";

const GAP_DU = 12;
const PAD_DU = 12;
const LABEL_DU = 12;

/** La ref es reactiva: también observa el grid que aparece tras un estado vacío. */
export function useVirtualGrid(count: number, step: ThumbStep, initialOffset = 0) {
  const [element, scrollRef] = useState<HTMLDivElement | null>(null);
  const [metrics, setMetrics] = useState({ width: 0, unit: 1, pixels: 128, compact: false });
  useEffect(() => {
    if (!element) return;
    const read = () => {
      const next = {
        width: element.clientWidth, unit: du(1), pixels: pixelsFor(step),
        compact: element.closest(".shell")?.getAttribute("data-mode") === "min",
      };
      setMetrics(previous => previous.width === next.width && previous.unit === next.unit &&
        previous.pixels === next.pixels && previous.compact === next.compact ? previous : next);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    const styles = new MutationObserver(read);
    styles.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    const shell = element.closest(".shell");
    if (shell) styles.observe(shell, { attributes: true, attributeFilter: ["data-mode"] });
    window.addEventListener("resize", read);
    return () => { observer.disconnect(); styles.disconnect(); window.removeEventListener("resize", read); };
  }, [element, step]);

  const { columns, gap, cellWidth } = useMemo(() => {
    const { width, unit } = metrics;
    const usable = Math.max(0, width - PAD_DU * unit * 2);
    if (metrics.compact) {
      const gap = GAP_DU * unit;
      return { columns: 3, gap, cellWidth: Math.max(1, (usable - gap * 2) / 3) };
    }
    const columns = width === 0 ? 1 : Math.max(1, Math.floor((usable + GAP_DU * unit) / ((step + GAP_DU) * unit)));
    const gap = columns <= 1 ? GAP_DU * unit : Math.max(GAP_DU * unit, (usable - columns * step * unit) / (columns - 1));
    return {columns, gap, cellWidth: step * unit};
  }, [metrics, step]);
  const virtualizer = useVirtualizer({
    initialOffset,
    count: Math.ceil(count / columns),
    getScrollElement: () => element,
    estimateSize: () => cellWidth * 0.75 + (3 + LABEL_DU + 3 * 2 + GAP_DU) * metrics.unit,
    overscan: 5,
  });
  return { scrollRef, columns, gap, cellWidth, width: metrics.width, pixels: metrics.pixels, virtualizer };
}
