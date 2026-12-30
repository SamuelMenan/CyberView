/* El orbe en la ventana pequeña. Allí no cabe una barra —el canto superior
 * baja en platillo justo donde iría—, así que es la única entrada al menú. */

import * as Dropdown from "@radix-ui/react-dropdown-menu";

import "../../ui/Menu.css";
import "./Orb.css";
import { useWindow } from "../../store/window";
import { STRINGS } from "../../strings";
import MediaGlyph from "../../ui/MediaGlyph";
import { usePointerLight } from "../../ui/usePointerLight";
import type { Commands } from "../../types/menu";
import CommandItems from "./CommandItems";
import { ORB } from "./menus";

export default function OrbMenu({ commands }: { commands: Commands }) {
  const light = usePointerLight();
  /* Un poco a la derecha: su esquina de abajo caía fuera de la silueta. */
  const shift = 6 * useWindow((s) => s.scale);
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <button type="button" className="app-orb is-button" title={STRINGS.menuTitles.file} aria-label={STRINGS.menuTitles.file} {...light}>
          <MediaGlyph name="down" />
        </button>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="menu-pop" align="start" alignOffset={shift} sideOffset={4}>
          <CommandItems parts={Dropdown} groups={ORB} commands={commands} />
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
