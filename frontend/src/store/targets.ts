/* Sobre qué archivos actúa una orden: los elegidos si son varios, y si no,
 * el que está delante. */

import { useMemo } from "react";
import { create } from "zustand";

import { rateFiles, turnFiles } from "../services/files";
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

interface Change {
  /** Pone en pantalla lo nuevo; devuelve cómo volver. */
  show: () => () => void;
  save: () => Promise<unknown>;
  /** Lo mismo, al revés. */
  undo: () => Change;
}

const UNDO_MAX = 50;

/** Lo último que se hizo con las estrellas y los giros, para deshacerlo. */
export const useHistory = create<{ changes: Change[] }>(() => ({ changes: [] }));

/** Se ve al momento; si no se pudo guardar, vuelve como estaba y se dice. */
function apply(change: Change): void {
  const back = change.show();
  void change.save().catch((reason: unknown) => {
    back();
    useHistory.setState(({ changes }) => ({ changes: changes.filter((entry) => entry !== change) }));
    useNotice.getState().report(reason);
  });
}

function doIt(change: Change): void {
  apply(change);
  useHistory.setState(({ changes }) => ({ changes: [...changes, change].slice(-UNDO_MAX) }));
}

/** Deshace lo último. Dice si había algo. */
export function undo(): boolean {
  const { changes } = useHistory.getState();
  const last = changes[changes.length - 1];
  if (!last) return false;
  useHistory.setState({ changes: changes.slice(0, -1) });
  apply(last.undo());
  return true;
}

const turned = (files: readonly MediaItem[], by: 1 | 3): Change => ({
  show: () => {
    const { items, setTurns } = useLibrary.getState();
    const ids = new Set(files.map(({ id }) => id));
    const before = items.filter(({ id }) => ids.has(id));
    setTurns(new Map(before.map(({ id, turns }) => [id, (turns + by) % 4])));
    return () => setTurns(new Map(before.map(({ id, turns }) => [id, turns])));
  },
  save: () => turnFiles(files.map(({ path }) => path), by),
  undo: () => turned(files, by === 1 ? 3 : 1),
});

/** Gira los archivos `by` cuartos a la derecha, desde como esté cada uno. */
export function turn(files: MediaItem[], by: 1 | 3): void {
  if (files.length > 0) doIt(turned(files, by));
}

/** Cada archivo con sus estrellas: al deshacer no todos vuelven a las mismas. */
const rated = (stars: ReadonlyMap<MediaItem, number>): Change => ({
  show: () => {
    const { setRatings } = useLibrary.getState();
    setRatings(new Map([...stars].map(([{ id }, value]) => [id, value])));
    return () => setRatings(new Map([...stars.keys()].map(({ id, rating }) => [id, rating])));
  },
  save: () => Promise.all([...new Set(stars.values())].map((value) =>
    rateFiles([...stars].filter(([, its]) => its === value).map(([{ path }]) => path), value))),
  undo: () => rated(new Map([...stars].map(([file, value]) => [{ ...file, rating: value }, file.rating]))),
});

export function rate(files: MediaItem[], rating: number): void {
  if (files.length > 0) doIt(rated(new Map(files.map((file) => [file, rating]))));
}
