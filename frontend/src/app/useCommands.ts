/* Qué hace cada orden de los menús. Los menús solo las pintan. */

import { useMemo } from "react";

import { useScan } from "../features/source/useScan";
import { cameraCards } from "../services/drives";
import { closeWindow } from "../services/window";
import { useDrives } from "../store/drives";
import { useLibrary } from "../store/library";
import { useUi } from "../store/ui";
import { useWindow } from "../store/window";
import type { Commands } from "../types/menu";

export function useCommands(): Commands {
  const setView = useUi((s) => s.setView);
  const setFilter = useUi((s) => s.setFilter);
  const enterFull = useWindow((s) => s.enterFull);
  const hasMedia = useLibrary((s) => s.items.length > 0);
  // Menú y arrastre comparten sesión y avisos de error.
  const { openSource, pickAndScan, rescan } = useScan();
  /* La primera tarjeta puesta: casi siempre hay cero o una, y la pantalla
   * de origen las ofrece todas. */
  const card = useDrives((s) => cameraCards(s.drives)[0]?.mount);

  return useMemo(() => ({
    open: () => void pickAndScan(),
    openCamera: card === undefined ? undefined : () => void openSource(card),
    rescan: hasMedia ? () => void rescan() : undefined,
    import: hasMedia ? () => setView("import") : undefined,
    viewAll: () => setFilter("all"),
    viewPhotos: () => setFilter("image"),
    viewVideos: () => setFilter("video"),
    fullSize: enterFull,
    settings: () => setView("settings"),
    cache: () => setView("cache"),
    diagnostics: () => setView("diagnostics"),
    about: () => setView("about"),
    exit: () => void closeWindow(),
  }), [card, enterFull, hasMedia, openSource, pickAndScan, rescan, setFilter, setView]);
}
