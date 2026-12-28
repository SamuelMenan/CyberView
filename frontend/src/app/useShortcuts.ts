import { useEffect } from "react";

import { useLibrary } from "../store/library";
import { useUi } from "../store/ui";
import type { Commands } from "../types/menu";
import { commandFor } from "../utils/shortcuts";

const TYPING = "input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select, [contenteditable=true]";
const OPEN = '[role="menu"], [role="dialog"]';

/** El teclado, sobre las mismas órdenes que los menús. */
export function useShortcuts(commands: Commands): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const id = commandFor(event);
      if (id === undefined || document.querySelector(OPEN)) return;
      const target = event.target instanceof Element ? event.target : null;
      /* Escribiendo, Ctrl+A es el texto; las de función siguen valiendo. */
      if (target?.closest(TYPING) && !/^F\d+$/.test(event.key)) return;
      if (id === "copy" && String(window.getSelection() ?? "") !== "") return;
      const command = commands[id];
      if (!command) {
        /* F5, Ctrl+P o Ctrl+F son del navegador si nadie los para. */
        if (event.key !== "," && event.key !== ".") event.preventDefault();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      command.run();
    };
    /* Antes que los demás: el visor usa el 0 y el 1 sin Ctrl. */
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [commands]);

  /* El botón «atrás» del ratón: a la galería, desde donde sea. */
  useEffect(() => {
    const onBack = (event: MouseEvent) => {
      if (event.button !== 3) return;
      event.preventDefault();
      const { view, setView } = useUi.getState();
      if (view !== "library" && useLibrary.getState().items.length > 0) setView("library");
    };
    document.addEventListener("mouseup", onBack);
    return () => document.removeEventListener("mouseup", onBack);
  }, []);
}
