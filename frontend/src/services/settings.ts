/* Las preferencias de producto, y dónde viven.
 *
 * Son tres, las de `SPEC.md` §29 que el programa ya sabe usar: tema,
 * tamaño de miniatura y carpeta de destino. El idioma llega cuando exista
 * la traducción, no antes — un selector que no cambia nada es peor que no
 * tenerlo.
 *
 * ── Por qué localStorage y no `tauri-plugin-store` ─────────────────────
 * `PLAN.md` §4 aprobó el plugin para esto, así que no elegir es una
 * decisión y conviene dejarla escrita.
 *
 * Contra el plugin: son tres valores y ninguno necesita un archivo que
 * nadie va a abrir. A cambio traería una caja de Rust, un paquete de npm,
 * dos permisos más en `capabilities/` —que se compilan en el binario, o
 * sea reinicio— y una capa asíncrona alrededor de leer un tema.
 *
 * Y sobre todo: **en Chrome no existe**. El sistema visual se revisa en
 * `?demo=1`, y ahí el plugin no responde, así que probar el tema claro
 * contra el oscuro pediría justo el entorno donde no se puede probar.
 * localStorage funciona en los dos.
 *
 * Si algún día hacen falta ajustes exportables o legibles desde fuera, el
 * plugin sigue aprobado y el cambio es este archivo: nadie más sabe dónde
 * se guarda esto.
 *
 * No se mezcla con `windowPreference.ts` a propósito. Aquello es estado
 * de VENTANA —va con la máquina— y esto son preferencias de producto.
 * Comparten mecanismo y no significado.
 */

import { SORT_KEYS, type SortKey } from "../utils/sort";
import { THUMB_STEPS, type ThumbStep } from "./thumbs";

/** Cómo se reparten las carpetas al importar. Las plantillas las entiende
 * `import/layout.rs`. */
export const LAYOUTS = ["{year}/{month}/{type}", "{year}/{date}", "{date}", "{camera}/{date}", "{type}"] as const;
export type Layout = (typeof LAYOUTS)[number];

/** La plantilla entera: las carpetas y, si se pide, el nombre. */
export const templateOf = ({ layout, datedNames }: Pick<Settings, "layout" | "datedNames">): string =>
  (datedNames ? `${layout}/{date} {name}` : layout);

/** Sistema sigue a Windows; los otros dos mandan sobre él. */
export type Theme = "system" | "light" | "dark";

export interface Settings {
  theme: Theme;
  thumbStep: ThumbStep;
  /** `null` = todavía no elegida; la sugiere Rust con `default_destination`. */
  destination: string | null;
  /**
   * El aparato entero, un cuarto más grande. `PLAN.md` §5.2.
   *
   * Se llama "texto grande" y agranda mucho más que el texto, porque en
   * este programa todo está en unidades de diseño: subir la unidad sube
   * la tipografía, los biseles, las celdas y la ventana a la vez. Es lo
   * correcto — un texto grande dentro de controles pequeños no se lee
   * mejor, se lee apretado.
   */
  largeText: boolean;
  /** Los avisos de tarjeta conectada y copia terminada. */
  sounds: boolean;
  sortBy: SortKey;
  /** Al revés de lo natural de cada orden. */
  sortReversed: boolean;
  groupByDay: boolean;
  repeat: boolean;
  shuffle: boolean;
  /** Al acabar un vídeo empieza el siguiente. */
  continuous: boolean;
  alwaysOnTop: boolean;
  layout: Layout;
  /** Con la fecha delante: las cámaras vuelven a empezar por el 1. */
  datedNames: boolean;
  /** Una cámara recién conectada se abre sola. */
  openCards: boolean;
  /** Releer cada copia y compararla con el original. */
  verifyCopies: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  thumbStep: THUMB_STEPS[0],
  destination: null,
  largeText: false,
  sounds: true,
  sortBy: "date",
  sortReversed: false,
  groupByDay: false,
  repeat: false,
  shuffle: false,
  continuous: false,
  alwaysOnTop: false,
  layout: LAYOUTS[0],
  datedNames: false,
  openCards: false,
  verifyCopies: false,
};

const KEY = "cv.settings";

function oneOf<T>(allowed: readonly T[], value: unknown, fallback: T): T {
  return allowed.find((entry) => entry === value) ?? fallback;
}

const SWITCHES = ["sounds", "largeText", "sortReversed", "groupByDay", "repeat", "shuffle", "continuous", "alwaysOnTop", "verifyCopies", "datedNames", "openCards"] as const;

function isTheme(value: unknown): value is Theme {
  return value === "system" || value === "light" || value === "dark";
}

function isStep(value: unknown): value is ThumbStep {
  return THUMB_STEPS.some((step) => step === value);
}

/**
 * Lo guardado, campo a campo.
 *
 * Se valida cada uno por separado y no el objeto entero: un archivo de
 * una versión anterior, o editado a mano, no debe tirar las otras dos
 * preferencias por traer una mal. Con `JSON.parse` envuelto porque
 * `localStorage` lanza en ventana privada y con los datos de sitio
 * bloqueados, y no poder recordar un tema no es motivo para no arrancar.
 */
export function readSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return DEFAULT_SETTINGS;

    const stored: unknown = JSON.parse(raw);
    if (typeof stored !== "object" || stored === null) return DEFAULT_SETTINGS;

    const bag = stored as Record<string, unknown>;
    const switches = Object.fromEntries(SWITCHES.map((name) =>
      [name, typeof bag[name] === "boolean" ? bag[name] : DEFAULT_SETTINGS[name]])) as Pick<Settings, (typeof SWITCHES)[number]>;
    return {
      theme: isTheme(bag.theme) ? bag.theme : DEFAULT_SETTINGS.theme,
      thumbStep: isStep(bag.thumbStep) ? bag.thumbStep : DEFAULT_SETTINGS.thumbStep,
      destination:
        typeof bag.destination === "string" && bag.destination !== ""
          ? bag.destination
          : DEFAULT_SETTINGS.destination,
      sortBy: oneOf(SORT_KEYS, bag.sortBy, DEFAULT_SETTINGS.sortBy),
      layout: oneOf(LAYOUTS, bag.layout, DEFAULT_SETTINGS.layout),
      ...switches,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function writeSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* Sin persistencia el programa funciona igual; solo olvida. */
  }
}

/* ── El tema ────────────────────────────────────────────────────────────
 * `tokens.dark.css` cuelga de `[data-theme="dark"]`, así que aplicar el
 * tema es poner o quitar ese atributo. Nada más: el modo oscuro no mueve
 * un píxel, solo cambia el bloque de color (`VISUAL.md` §6).
 */

const DARK_QUERY = "(prefers-color-scheme: dark)";

function prefersDark(): boolean {
  try {
    return window.matchMedia(DARK_QUERY).matches;
  } catch {
    /* `matchMedia` no existe en un entorno sin ventana. Claro es el
     * canónico, así que es la caída correcta. */
    return false;
  }
}

export function applyTheme(theme: Theme): void {
  const dark = theme === "dark" || (theme === "system" && prefersDark());

  if (dark) {
    document.documentElement.setAttribute("data-theme", "dark");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

/**
 * Sigue al sistema mientras el tema sea `system`.
 *
 * Hace falta porque Windows cambia de tema solo —al anochecer, con la
 * batería— y un programa que dice "sistema" y luego no se entera está
 * mintiendo en su propio ajuste.
 */
export function watchSystemTheme(onChange: () => void): () => void {
  try {
    const query = window.matchMedia(DARK_QUERY);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  } catch {
    return () => {};
  }
}
