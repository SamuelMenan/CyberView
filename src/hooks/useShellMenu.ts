/* Qué hace cada entrada de la barra de menús.
 *
 * Vive aquí y no en `App.tsx` por la regla de las 80 líneas de
 * CLAUDE.md, que no es un capricho de formato: en cuanto App empieza a
 * saber de escaneos, de filtros y de salir del programa, se convierte en
 * el sitio donde acaba todo lo que no tiene casa. Esto es lo que la
 * regla estaba protegiendo.
 *
 * `ShellMenu` es presentación pura y recibe estas funciones sin saber
 * qué significan.
 */

import { useMemo } from "react";

import type { ShellMenuActions } from "../components/ShellMenu";
import { useScan } from "./useScan";
import { cameraCards } from "../services/drives";
import { closeWindow } from "../services/window";
import { useDrives } from "../store/drives";
import { useUi } from "../store/ui";
import { useWindow } from "../store/window";

export function useShellMenu(): ShellMenuActions {
  const setView = useUi((s) => s.setView);
  const setFilter = useUi((s) => s.setFilter);

  // Menú y arrastre comparten sesión y avisos de error.
  const { openSource, pickAndScan, rescan } = useScan();

  /* La primera tarjeta puesta. Son casi siempre cero o una; con dos
   * lectores, abrir la primera es mejor que no hacer nada, y la pantalla
   * de origen las ofrece las dos. */
  const drives = useDrives((s) => s.drives);
  const card = useMemo(() => cameraCards(drives)[0] ?? null, [drives]);

  return useMemo(
    () => ({
      onOpenFolder: () => void pickAndScan(),
      onOpenCamera: () => {
        if (card !== null) void openSource(card.mount);
      },
      // Repite el origen anterior, incluso si era una selección de rutas.
      onRescan: () => void rescan(),
      onImport: () => setView("import"),
      onSettings: () => setView("settings"),
      onCache: () => setView("cache"),
      onDiagnostics: () => setView("diagnostics"),
      /* `enterFull` y no un cambio alterno: esta entrada solo se
       * enseña a tamaño mínimo, así que solo puede ir en una dirección.
       * Para volver está el botón de la franja de título. */
      onFullSize: useWindow.getState().enterFull,
      onExit: () => void closeWindow(),
      onFilter: setFilter,
    }),
    [card, openSource, pickAndScan, rescan, setFilter, setView],
  );
}
