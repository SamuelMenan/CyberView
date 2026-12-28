import { useEffect } from "react";
import { lookAt } from "../../services/gaze";
import type { MediaItem } from "../../types/media";
import type { Row } from "../../utils/gridRows";

/** Avisa de qué fotos hay delante cada vez que cambian: `shown` son las filas a
 * la vista y `mounted` las que hay dibujadas, contando las de los bordes. */
export function useGaze(items: MediaItem[], rows: Row[], shown: Span | null, mounted: Span | null, pixels: number): void {
  const [from, to] = [shown?.startIndex ?? 0, shown?.endIndex ?? -1];
  const [first, last] = [mounted?.startIndex ?? 0, mounted?.endIndex ?? -1];
  useEffect(() => {
    if (to < from || pixels <= 0) return;
    const { paths, visible } = gazeOrder(items, rows, { startIndex: from, endIndex: to }, { startIndex: first, endIndex: last });
    lookAt(paths, visible, pixels);
  }, [items, rows, from, to, first, last, pixels]);
  useEffect(() => () => lookAt([], 0, pixels), [pixels]);
}

export interface Span { startIndex: number; endIndex: number }

/** Lo que se ve, de arriba abajo; después lo de debajo, y al final lo de encima. */
export function gazeOrder(items: MediaItem[], rows: Row[], shown: Span, mounted: Span): { paths: string[]; visible: number } {
  const pathsOf = (from: number, to: number) => rows.slice(from, Math.max(from, to + 1))
    .flatMap((row) => (row.kind === "title" ? [] : items.slice(row.start, row.end)))
    .map(({ path }) => path);
  const seen = pathsOf(shown.startIndex, shown.endIndex);
  return { visible: seen.length, paths: [
    ...seen,
    ...pathsOf(shown.endIndex + 1, mounted.endIndex),
    ...pathsOf(mounted.startIndex, shown.startIndex - 1),
  ] };
}
