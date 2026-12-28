/* La barra de menús, a tamaño completo.
 *
 * Radix pone el comportamiento —flechas, abrir el de al lado, `Escape`,
 * devolver el foco— y ni un píxel: el aspecto sale de `ui/Menu.css`. */

import * as Menubar from "@radix-ui/react-menubar";

import "../../ui/Menu.css";
import type { Commands } from "../../types/menu";
import CommandItems from "./CommandItems";
import { BAR } from "./menus";

export default function MenuBar({ commands }: { commands: Commands }) {
  return (
    <Menubar.Root className="menu-bar">
      {BAR.map(({ title, groups }) => (
        <Menubar.Menu key={title}>
          <Menubar.Trigger className="menu-title">{title}</Menubar.Trigger>
          <Menubar.Portal>
            <Menubar.Content className="menu-pop" align="start" sideOffset={2}>
              <CommandItems parts={Menubar} groups={groups} commands={commands} />
            </Menubar.Content>
          </Menubar.Portal>
        </Menubar.Menu>
      ))}
    </Menubar.Root>
  );
}
