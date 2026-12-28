/* Qué hay en la tarjeta, contado. */

import type { MediaItem } from "../types/media";
import type { ItemDetails } from "../types/metadata";

export interface Tally { name: string; count: number; bytes: number }

export interface Summary {
  photos: number;
  videos: number;
  bytes: number;
  /** Segundos de vídeo, de los que se sabe la duración. */
  playing: number;
  first: number | null;
  latest: number | null;
  rated: number;
  imported: number;
  /** Del día más antiguo al más reciente. */
  days: { time: number; count: number }[];
  types: Tally[];
  /** Con el nombre vacío, los que no dicen qué cámara. */
  cameras: Tally[];
}

function tally(items: MediaItem[], nameOf: (item: MediaItem) => string): Tally[] {
  const groups = new Map<string, Tally>();
  for (const item of items) {
    const name = nameOf(item);
    const group = groups.get(name) ?? { name, count: 0, bytes: 0 };
    group.count += 1;
    group.bytes += item.size;
    groups.set(name, group);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);
const count = (items: MediaItem[], test: (item: MediaItem) => boolean) => items.reduce((sum, item) => sum + (test(item) ? 1 : 0), 0);

export function summarise(items: MediaItem[], details: ReadonlyMap<string, ItemDetails>, dateOf: (item: MediaItem) => number | null): Summary {
  const times = items.map(dateOf).filter((time): time is number => time !== null).sort((a, b) => a - b);
  const days = new Map<number, number>();
  for (const time of times) days.set(midnight(time), (days.get(midnight(time)) ?? 0) + 1);
  return {
    photos: count(items, ({ kind }) => kind === "image"),
    videos: count(items, ({ kind }) => kind === "video"),
    bytes: items.reduce((sum, { size }) => sum + size, 0),
    playing: items.reduce((sum, { id }) => sum + (details.get(id)?.duration ?? 0), 0),
    first: times[0] ?? null,
    latest: times[times.length - 1] ?? null,
    rated: count(items, ({ rating }) => rating > 0),
    imported: count(items, ({ imported }) => imported),
    days: [...days].map(([time, total]) => ({ time, count: total })),
    types: tally(items, ({ fileName }) => fileName.slice(fileName.lastIndexOf(".") + 1).toUpperCase()),
    cameras: tally(items, ({ id }) => details.get(id)?.camera ?? ""),
  };
}
