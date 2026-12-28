/* Las preferencias de producto, en memoria.
 *
 * Cada `set` escribe en el disco del navegador a la vez: son tres valores
 * y guardarlos cuesta nada, así que no hay nada que agrupar ni que
 * retrasar. Dónde se guardan es cosa de `services/settings.ts`, y aquí no
 * se sabe.
 *
 * `thumbStep` vivía en `store/ui.ts` y se ha mudado aquí. No es estado de
 * pantalla: es una preferencia que `SPEC.md` §29 pide recordar, y tenerla
 * en los dos sitios habría sido cuestión de tiempo que se separaran. En
 * `ui.ts` se queda la búsqueda, que sí es de la sesión y no se guarda.
 */

import { create } from "zustand";

import {
  DEFAULT_SETTINGS,
  applyTheme,
  readSettings,
  writeSettings,
  type Settings,
  type Theme,
} from "../services/settings";
import type { ThumbStep } from "../services/thumbs";
import { crossfade } from "../utils/motion";
import { useWindow } from "./window";

interface SettingsState extends Settings {
  setTheme: (theme: Theme) => void;
  setThumbStep: (thumbStep: ThumbStep) => void;
  setDestination: (destination: string) => void;
  setLargeText: (largeText: boolean) => void;
  setSounds: (sounds: boolean) => void;
  /** Re-evalúa el tema sin cambiarlo: para cuando Windows cambia el suyo. */
  /** Los que no hacen nada más que recordarse. */
  change: (patch: Partial<Omit<Settings, "theme" | "largeText">>) => void;
  refreshTheme: () => void;
}

const initial = readSettings();
const NAMES = Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[];

export const useSettings = create<SettingsState>((set, get) => {
  /* Un solo sitio que persiste, en vez de repetir `writeSettings` en cada
   * setter y olvidarse en el cuarto.
   *
   * Los campos se listan a mano porque el estado lleva además los
   * setters, y `writeSettings(get())` guardaría funciones en el JSON. El
   * tipo `Settings` es la red: añadir un campo y no ponerlo aquí no
   * compila, que es exactamente lo que pasó al añadir `largeText`. */
  const commit = (patch: Partial<Settings>) => {
    const next = { ...get(), ...patch };
    writeSettings(Object.fromEntries(NAMES.map((name) => [name, next[name]])) as unknown as Settings);
    set(patch);
  };

  return {
    ...initial,

    setTheme: (theme) => {
      crossfade(() => applyTheme(theme));
      commit({ theme });
    },
    setThumbStep: (thumbStep) => commit({ thumbStep }),
    change: commit,
    setDestination: (destination) => commit({ destination }),
    setSounds: (sounds) => commit({ sounds }),

    /* Cambiarlo repinta el aparato entero: `--cv-u` decide todas las
     * medidas. Se aplica ANTES de persistir por el mismo motivo por el
     * que `setTheme` lo hace — lo que el usuario acaba de pedir tiene que
     * verse, y guardar es lo de después. */
    setLargeText: (largeText) => {
      commit({ largeText });
      useWindow.getState().setLargeText(largeText);
    },
    refreshTheme: () => applyTheme(get().theme),
  };
});
