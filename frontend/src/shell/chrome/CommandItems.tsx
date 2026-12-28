/* Las entradas de un menú, para los tres que hay. Radix trae la barra y el
 * desplegable por separado, con las mismas piezas: se le pasa cuál. */

import { Fragment } from "react";
import type * as Dropdown from "@radix-ui/react-dropdown-menu";

import { scanSource } from "../../store/scanSession";
import { useRecent } from "../../store/recent";
import { STRINGS } from "../../strings";
import type { Commands } from "../../types/menu";
import { SHORTCUTS } from "../../utils/shortcuts";
import type { Entry, Groups } from "./menus";

export type Parts = Pick<typeof Dropdown,
  "Item" | "CheckboxItem" | "ItemIndicator" | "Separator" | "Sub" | "SubTrigger" | "SubContent" | "Portal">;

interface Props { parts: Parts; groups: Groups; commands: Commands }

export default function CommandItems({ groups, ...rest }: Props) {
  return groups.map((group, index) => (
    <Fragment key={index}>
      {index > 0 && <rest.parts.Separator className="menu-sep" />}
      {group.map((entry) => <EntryItem key={typeof entry === "string" ? entry : entry.title} entry={entry} {...rest} />)}
    </Fragment>
  ));
}

function EntryItem({ entry, parts: Menu, commands }: { entry: Entry } & Omit<Props, "groups">) {
  if (entry === "recent") return <Recent parts={Menu} />;
  if (typeof entry !== "string") {
    return <Submenu parts={Menu} title={entry.title}>
      <CommandItems parts={Menu} groups={entry.groups} commands={commands} />
    </Submenu>;
  }
  const command = commands[entry];
  const label = STRINGS.commands[entry];
  const keys = SHORTCUTS[entry];
  const right = keys && <span className="menu-keys">{keys}</span>;
  if (command?.checked === undefined) {
    return <Menu.Item className="menu-item" disabled={!command} onSelect={command?.run}>{label}{right}</Menu.Item>;
  }
  return <Menu.CheckboxItem className="menu-item" checked={command.checked} onSelect={command.run}>
    <span className="menu-label">{label}<Menu.ItemIndicator>✓</Menu.ItemIndicator></span>{right}
  </Menu.CheckboxItem>;
}

function Submenu({ parts: Menu, title, disabled, children }: {
  parts: Parts; title: string; disabled?: boolean; children: React.ReactNode;
}) {
  return <Menu.Sub>
    <Menu.SubTrigger className="menu-item" disabled={disabled}>{title}<span className="menu-more" aria-hidden="true" /></Menu.SubTrigger>
    <Menu.Portal>
      <Menu.SubContent className="menu-pop" collisionPadding={4}>{children}</Menu.SubContent>
    </Menu.Portal>
  </Menu.Sub>;
}

function Recent({ parts: Menu }: { parts: Parts }) {
  const { paths, clear } = useRecent();
  return <Submenu parts={Menu} title={STRINGS.menuTitles.recent} disabled={paths.length === 0}>
    {paths.map((path) => (
      <Menu.Item key={path} className="menu-item" onSelect={() => void scanSource(path).catch(() => {})}>{path}</Menu.Item>
    ))}
    <Menu.Separator className="menu-sep" />
    <Menu.Item className="menu-item" onSelect={clear}>{STRINGS.menuTitles.clearRecent}</Menu.Item>
  </Submenu>;
}
