/* La ventana, y el único sitio que decide sobre ella: modo, escala y
 * pantalla completa.
 *
 * Los tres van juntos porque cambian el tamaño, y Windows contesta a
 * cualquiera con el mismo aviso de «ha cambiado de tamaño». Repartidos,
 * cada parte respondía a ese aviso sin saber qué había pedido la otra. */

import { create } from "zustand";
import { casingSettled } from "../services/regionQueue";
import {
  concealWindow,
  isWindowMaximized,
  isWindowMinimized,
  lockToChassis,
  maximizeWindow,
  onWindowResized,
  restoreWindow,
  revealWindow,
  setWindowFullscreen,
  showWindow,
  unlockSize,
} from "../services/window";
import { returnToPlace, watchPlace } from "../services/windowPlace";
import { readPreferredMode, writePreferredMode } from "../services/windowPreference";
import type { WindowMode } from "../types/window";
import { chassisSize, LARGE_TEXT_FACTOR, scaleForScreen } from "../utils/scale";

interface WindowState {
  /** `min` es la silueta flotante; `full`, el rectángulo acoplado. */
  mode: WindowMode;
  /** Píxeles CSS que vale una unidad de diseño. */
  scale: number;
  /** El visor ocupa el monitor. La carcasa sigue debajo. */
  fullscreen: boolean;
  /** Prepara la ventana y la enseña. Una vez, antes de montar. */
  open: (options: {
    largeText: boolean; mode?: WindowMode; scale?: number;
    /** Lo que hay que esperar antes de enseñarla. */
    ready?: Promise<unknown>;
  }) => Promise<void>;
  setLargeText: (on: boolean) => void;
  setFullscreen: (on: boolean) => void;
  /** Órdenes con dirección. El modo cambia cuando Windows lo confirma. */
  enterFull: () => void;
  enterMin: () => void;
  /** Del modo en que está al otro. */
  toggleSize: () => void;
}

export const useWindow = create<WindowState>((set, get) => {
  let largeText = false;
  /* Solo al revisar en el navegador, donde no hay ventana que medir. */
  let fixedScale: number | undefined;

  /** La escala de este monitor con el ajuste de texto, ya aplicada. */
  function applyScale(): number {
    const scale = fixedScale
      ?? scaleForScreen(window.screen.width, window.screen.height, largeText ? LARGE_TEXT_FACTOR : 1);
    document.documentElement.style.setProperty("--cv-scale", String(scale));
    set({ scale });
    return scale;
  }

  /* La ventana pequeña es una skin: mide lo que mide el aparato y no se
   * redimensiona, porque la silueta solo es correcta a su proporción. */
  async function fitToChassis(): Promise<void> {
    const { width, height } = chassisSize(applyScale());
    await lockToChassis(width, height);
  }

  /** Pregunta a Windows en qué modo está la ventana y la deja acorde.
   * Contesta si el modo es de fiar. */
  async function adopt(): Promise<boolean> {
    /* A pantalla completa la ventana NO está maximizada: se concluiría
     * «pequeña» y el vídeo se encogería nada más entrar. Minimizada,
     * tampoco: el aparato se encogía sin que nadie lo viera. */
    if (get().fullscreen || (await isWindowMinimized())) return false;
    const mode: WindowMode = (await isWindowMaximized()) ? "full" : "min";
    if (get().fullscreen) return false;
    set({ mode });
    if (mode === "full") await unlockSize();
    else await fitToChassis();
    return true;
  }

  /* Un cambio de modo trae varios avisos de tamaño seguidos. Solo el
   * último sabe que la ventana ya está quieta. */
  let latest = 0;

  /** Deja la ventana acorde y la enseña cuando está pintada. */
  async function sync(): Promise<boolean> {
    const mine = ++latest;
    try {
      return await adopt();
    } finally {
      await casingSettled();
      if (mine === latest) await revealWindow();
    }
  }

  /** Cambia de modo detrás de una foto de la ventana: a la vista se mezclaban las
   * piezas de los dos. */
  async function change(order: () => Promise<void>): Promise<void> {
    await concealWindow().catch(() => {});
    try {
      await order();
    } finally {
      await sync();
    }
  }

  /* Un cambio de tamaño que Windows rechace deja la ventana como estaba,
   * que sigue siendo usable: no hay nada que decirle al usuario. */
  const quietly = (work: Promise<unknown>) => void work.catch(() => {});

  return {
    mode: readPreferredMode(),
    scale: 1,
    fullscreen: false,

    open: async (options) => {
      largeText = options.largeText;
      fixedScale = options.scale;
      /* Síncrono y lo primero: la escala decide todas las medidas, y
       * ponerla después de montar repintaría el aparato entero. */
      applyScale();
      if (options.mode) set({ mode: options.mode });

      try {
        /* Siempre a la medida del aparato, también si luego se maximiza:
         * si el maximizado fallara, queda un aparato entero y no uno
         * desbordado en la ventana de `tauri.conf.json`. */
        await fitToChassis();
        /* También si se maximiza: lo hace en el monitor donde esté. */
        if (!options.mode) await returnToPlace().catch(() => {});
        if (get().mode === "full") await maximizeWindow();
      } catch {
        /* La ventana se enseña igual, aunque sea a otro tamaño. */
      }
      /* PASE LO QUE PASE: una ventana que no aparece parece un programa
       * que no arranca. */
      await options.ready;
      await showWindow().catch(() => {});
      if (options.mode) return;
      try {
        /* Después de asentarse, y sin guardarlo: esto comprueba lo que se
         * acaba de hacer, no es una elección del usuario. */
        await sync();
        void watchPlace(() => get().mode === "min" && !get().fullscreen).catch(() => {});
        await onWindowResized(() => quietly(sync().then((sure) => {
          if (sure) writePreferredMode(get().mode);
        })));
      } catch {
        /* En el navegador no hay ventana: se queda en el modo pedido. */
      }
    },

    setLargeText: (on) => {
      largeText = on;
      /* Solo la ventana pequeña mide lo que el aparato. Las otras dos se
       * quedan como están y dentro cabe más o menos. */
      if (get().mode === "min" && !get().fullscreen) quietly(fitToChassis());
      else applyScale();
    },

    setFullscreen: (on) => {
      if (get().fullscreen === on) return;
      /* Antes de pedirlo: el aviso de tamaño llega enseguida y tiene que
       * encontrar la bandera puesta. Si Windows no quiere, se deshace. */
      set({ fullscreen: on });
      void setWindowFullscreen(on).catch(() => set({ fullscreen: !on }));
    },

    enterFull: () => quietly(change(maximizeWindow)),
    enterMin: () => quietly(change(restoreWindow)),
    toggleSize: () => (get().mode === "min" ? get().enterFull : get().enterMin)(),
  };
});
