/* El orbe en la ventana pequeña. Allí no cabe una barra —el canto superior
 * baja en platillo justo donde iría—, así que es la única entrada al menú. */

import { Fragment } from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";

import "../../ui/Menu.css";
import "./Orb.css";
import { STRINGS } from "../../strings";
import { usePointerLight } from "../../ui/usePointerLight";
import type { Commands } from "../../types/menu";
import { LABELS, ORB } from "./menus";

export default function OrbMenu({ commands }: { commands: Commands }) {
  const light = usePointerLight();
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <button type="button" className="app-orb is-button" title={STRINGS.menu.file} aria-label={STRINGS.menu.file} {...light} />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="menu-pop" align="start" sideOffset={4}>
          {ORB.map((group, index) => (
            <Fragment key={group[0]}>
              {index > 0 && <Dropdown.Separator className="menu-sep" />}
              {group.map((id) => (
                <Dropdown.Item key={id} className="menu-item" disabled={!commands[id]} onSelect={commands[id]}>
                  {LABELS[id]}
                </Dropdown.Item>
              ))}
            </Fragment>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
