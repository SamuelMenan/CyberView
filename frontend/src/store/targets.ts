/* Sobre qué archivos actúa una orden: los elegidos si son varios, y si no,
 * el que está delante. */

import { useMemo } from "react";

import { rateFiles } from "../services/files";
import type { MediaItem } from "../types/media";
import { useLibrary } from "./library";
import { useNotice } from "./notice";
import { useSelection } from "./selection";

function pick(items: MediaItem[], chosen: ReadonlySet<string>, selectedId: string | null): MediaItem[] {
  if (chosen.size > 0) return items.filter(({ id }) => chosen.has(id));
  const front = items.find(({ id }) => id === selectedId);
  return front ? [front] : [];
}

export function targets(): MediaItem[] {
  const { chosen, selectedId } = useSelection.getState();
  return pick(useLibrary.getState().items, chosen, selectedId);
}

export function useTargets(): MediaItem[] {
  const items = useLibrary((s) => s.items);
  const chosen = useSelection((s) => s.chosen);
  const selectedId = useSelection((s) => s.selectedId);
  return useMemo(() => pick(items, chosen, selectedId), [items, chosen, selectedId]);
}

/** Se ve al momento; si no se pudo guardar, vuelve como estaba y se dice. */
export function rate(items: MediaItem[], rating: number): void {
  if (items.length === 0) return;
  const before = new Map(items.map((item) => [item.id, item.rating]));
  const { setRatings } = useLibrary.getState();
  setRatings(new Map(items.map(({ id }) => [id, rating])));
  void rateFiles(items.map(({ path }) => path), rating).catch((reason: unknown) => {
    setRatings(before);
    useNotice.getState().report(reason);
  });
}
