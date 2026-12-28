/* El botón derecho sobre un archivo, esté en la cuadrícula o en el visor.
 *
 * Se escucha aquí y no en cada celda porque las órdenes son del programa, y
 * ni la galería ni el visor las conocen. */

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import * as Dropdown from "@radix-ui/react-dropdown-menu";

import CommandItems from "../shell/chrome/CommandItems";
import { FILE } from "../shell/chrome/menus";
import { useSelection } from "../store/selection";
import type { Commands } from "../types/menu";

export default function ContextMenu({ commands }: { commands: Commands }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const onMenu = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      /* En un campo de texto vale el de Windows: copiar y pegar. */
      if (target?.closest("input, textarea, .cv-selectable")) return;
      event.preventDefault();
      const cell = target?.closest<HTMLElement>(".cell[data-id], .viewer-frame");
      if (!cell) return;
      const { chosen, select } = useSelection.getState();
      const { id } = cell.dataset;
      /* Sobre uno de los elegidos, la orden es para todos ellos. */
      if (id !== undefined && !chosen.has(id)) select(id);
      /* Con el teclado no hay puntero: sale en el centro del archivo. */
      const box = cell.getBoundingClientRect();
      setAt(event.clientX === 0 && event.clientY === 0
        ? { x: box.left + box.width / 2, y: box.top + box.height / 2 }
        : { x: event.clientX, y: event.clientY });
    };
    document.addEventListener("contextmenu", onMenu);
    return () => document.removeEventListener("contextmenu", onMenu);
  }, []);

  return (
    <Dropdown.Root open={at !== null} onOpenChange={(open) => { if (!open) setAt(null); }} modal={false}>
      {/* En el body: dentro de la carcasa, «fijo» es respecto a ella. */}
      {createPortal(
        <Dropdown.Trigger asChild>
          <span key={at ? `${at.x},${at.y}` : "closed"} className="menu-point" aria-hidden="true"
            style={at ? { left: at.x, top: at.y } : undefined} />
        </Dropdown.Trigger>, document.body)}
      <Dropdown.Portal>
        <Dropdown.Content className="menu-pop" align="start" sideOffset={0} collisionPadding={4}
          onCloseAutoFocus={(event) => event.preventDefault()}>
          <CommandItems parts={Dropdown} groups={FILE} commands={commands} />
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
