/* Qué unidades hay montadas.
 *
 * Aquí **no** se llama a `invoke()` ni se escucha a Tauri: eso es de
 * `services/`. Este módulo guarda lo que le pasan, y por eso se prueba
 * sin doblar nada.
 *
 * Es un store y no un `useState` en `HomeView` porque lo miran dos sitios
 * que no se conocen: la pantalla de origen, que ofrece la tarjeta, y el
 * menú, que habilita `Open Camera`. Pasarlo por props obligaría a que el
 * chasis entero supiera de unidades para hacérselo llegar al menú.
 */

import { create } from "zustand";

import type { Drive } from "../types/media";

interface DrivesState {
  drives: Drive[];
  /**
   * Si ya se preguntó alguna vez.
   *
   * Sin esto, "todavía no se ha mirado" y "se miró y no hay ninguna" son
   * el mismo array vacío, y la pantalla no puede distinguir entre no
   * decir nada y decir que no hay tarjeta.
   */
  known: boolean;

  setDrives: (drives: Drive[]) => void;
}

export const useDrives = create<DrivesState>((set) => ({
  drives: [],
  known: false,

  /* Reemplaza, no acumula: el evento trae el estado completo, no un
   * incremento. Una unidad que ya no está en la lista es una unidad que
   * se retiró. */
  setDrives: (drives) => set({ drives, known: true }),
}));
