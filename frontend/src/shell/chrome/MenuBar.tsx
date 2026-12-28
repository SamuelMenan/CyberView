/* La barra de menús, a tamaño completo.
 *
 * Radix pone el comportamiento —flechas, abrir el de al lado, `Escape`,
 * devolver el foco— y ni un píxel: el aspecto sale de `ui/Menu.css`. */

import { Fragment } from "react";
import * as Menubar from "@radix-ui/react-menubar";

import "../../ui/Menu.css";
import type { Commands } from "../../types/menu";
import { BAR, LABELS } from "./menus";

export default function MenuBar({ commands }: { commands: Commands }) {
  return (
    <Menubar.Root className="menu-bar">
      {BAR.map(({ title, groups }) => (
        <Menubar.Menu key={title}>
          <Menubar.Trigger className="menu-title">{title}</Menubar.Trigger>
          <Menubar.Portal>
            <Menubar.Content className="menu-pop" align="start" sideOffset={2}>
              {groups.map((group, index) => (
                <Fragment key={group[0]}>
                  {index > 0 && <Menubar.Separator className="menu-sep" />}
                  {group.map((id) => (
                    <Menubar.Item key={id} className="menu-item" disabled={!commands[id]} onSelect={commands[id]}>
                      {LABELS[id]}
                    </Menubar.Item>
                  ))}
                </Fragment>
              ))}
            </Menubar.Content>
          </Menubar.Portal>
        </Menubar.Menu>
      ))}
    </Menubar.Root>
  );
}
