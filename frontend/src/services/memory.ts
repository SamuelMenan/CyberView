/* Lo que se recuerda entre sesiones y no es un ajuste: las últimas carpetas
 * y por dónde iba cada vídeo. */

function read<T>(key: string, fallback: T, valid: (value: unknown) => value is T): T {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Sin sitio se olvida, y no pasa nada. */
  }
}

const RECENT = "cv.recent";
const RECENT_MAX = 6;
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === "string");

export const readRecent = (): string[] => read(RECENT, [], isTexts).slice(0, RECENT_MAX);

/** La que se acaba de abrir pasa a la primera. Devuelve la lista nueva. */
export function noteRecent(path: string): string[] {
  const list = [path, ...readRecent().filter((entry) => entry.toLowerCase() !== path.toLowerCase())].slice(0, RECENT_MAX);
  write(RECENT, list);
  return list;
}

export const clearRecent = (): void => write(RECENT, []);

const PLACES = "cv.places";
const PLACES_MAX = 200;
type Places = [key: string, seconds: number][];
const isPlaces = (value: unknown): value is Places => Array.isArray(value)
  && value.every((entry) => Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1] === "number");

/** Ni recién empezado ni casi terminado: ahí se empieza de nuevo. */
const EDGE_SECONDS = 5;

export const placeOf = (key: string): number | null =>
  read<Places>(PLACES, [], isPlaces).find(([entry]) => entry === key)?.[1] ?? null;

export function notePlace(key: string, seconds: number, duration: number): void {
  const others = read<Places>(PLACES, [], isPlaces).filter(([entry]) => entry !== key);
  const worth = seconds > EDGE_SECONDS && seconds < duration - EDGE_SECONDS;
  write(PLACES, worth ? [[key, Math.floor(seconds)], ...others].slice(0, PLACES_MAX) : others);
}

const SOUND = "cv.sound";
export interface Sound { volume: number; muted: boolean }
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isSound = (value: unknown): value is Sound => isObject(value)
  && typeof value.volume === "number" && value.volume >= 0 && value.volume <= 1 && typeof value.muted === "boolean";

export const readSound = (): Sound => read(SOUND, { volume: 1, muted: false }, isSound);
export const noteSound = ({ volume, muted }: Sound): void => write(SOUND, { volume, muted });

const PACE = "cv.slideshow";

/** Los segundos por foto del pase de diapositivas. */
export const readPace = (allowed: readonly number[], fallback: number): number =>
  read(PACE, fallback, (value): value is number => allowed.some((entry) => entry === value));
export const notePace = (seconds: number): void => write(PACE, seconds);

const CORNER = "cv.window.corner";
/** La esquina de la ventana pequeña, en píxeles físicos. */
export interface Corner { x: number; y: number }
const isCorner = (value: unknown): value is Corner => isObject(value) && Number.isInteger(value.x) && Number.isInteger(value.y);

export const readCorner = (): Corner | null => read<Corner | null>(CORNER, null, (value): value is Corner => isCorner(value));
export const noteCorner = ({ x, y }: Corner): void => write(CORNER, { x, y });
