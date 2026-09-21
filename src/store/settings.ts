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
  applyTheme,
  readSettings,
  writeSettings,
  type Settings,
  type Theme,
} from "../services/settings";
import type { ThumbStep } from "../services/thumbs";

interface SettingsState extends Settings {
  setTheme: (theme: Theme) => void;
  setThumbStep: (thumbStep: ThumbStep) => void;
  setDestination: (destination: string) => void;
  /** Re-evalúa el tema sin cambiarlo: para cuando Windows cambia el suyo. */
  refreshTheme: () => void;
}

const initial = readSettings();

export const useSettings = create<SettingsState>((set, get) => {
  /* Un solo sitio que persiste, en vez de repetir `writeSettings` en cada
   * setter y olvidarse en el cuarto. */
  const commit = (patch: Partial<Settings>) => {
    const { theme, thumbStep, destination } = { ...get(), ...patch };
    writeSettings({ theme, thumbStep, destination });
    set(patch);
  };

  return {
    ...initial,

    setTheme: (theme) => {
      applyTheme(theme);
      commit({ theme });
    },
    setThumbStep: (thumbStep) => commit({ thumbStep }),
    setDestination: (destination) => commit({ destination }),
    refreshTheme: () => applyTheme(get().theme),
  };
});
