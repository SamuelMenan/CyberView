import * as Dropdown from "@radix-ui/react-dropdown-menu";

import "./ShellMenu.css";
import "../shell/chrome/Orb.css";

import type { ShellMenuActions } from "./ShellMenu";
import { STRINGS } from "../strings";

/* ═══════════════════════════════════════════════════════════════════════
 * OrbMenu — el orbe, en modo mínimo.
 *
 * A tamaño mínimo no hay barra de menús: el canto superior baja en
 * platillo justo donde iría, y la referencia (`referenciafinal copy.jpg`)
 * no la tiene. El orbe es el único punto de entrada, y por eso aquí SÍ es
 * un `button` — a diferencia del orbe decorativo de tamaño completo, que
 * no despliega nada porque la barra ya está.
 *
 * Reúne lo mismo que la barra, sin separarlo en cuatro menús: con seis
 * entradas, cuatro submenús serían ceremonia.
 *
 * Radix pone el comportamiento y ni un píxel; el aspecto sale de
 * `ShellMenu.css`, que comparte con la barra para que una entrada se vea
 * igual en los dos modos.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function OrbMenu({
  actions,
  hasMedia,
  hasCard,
}: {
  actions: ShellMenuActions;
  hasMedia: boolean;
  hasCard: boolean;
}) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <button
          type="button"
          className="app-orb is-button"
          title={STRINGS.menu.file}
          aria-label={STRINGS.menu.file}
        />
      </Dropdown.Trigger>

      <Dropdown.Portal>
        <Dropdown.Content className="menu-pop" align="start" sideOffset={4}>
          <Dropdown.Item className="menu-item" onSelect={actions.onOpenFolder}>
            {STRINGS.menu.open}
          </Dropdown.Item>
          {/* Las dos superficies de menú dicen lo mismo. Que el orbe se
              quedara sin una entrada que la barra sí tiene es como se
              empieza a tener dos menús distintos. */}
          <Dropdown.Item
            className="menu-item"
            disabled={!hasCard}
            onSelect={actions.onOpenCamera}
          >
            {STRINGS.menu.openCamera}
          </Dropdown.Item>
          <Dropdown.Item
            className="menu-item"
            disabled={!hasMedia}
            onSelect={actions.onRescan}
          >
            {STRINGS.menu.rescan}
          </Dropdown.Item>

          <Dropdown.Separator className="menu-sep" />

          <Dropdown.Item
            className="menu-item"
            disabled={!hasMedia}
            onSelect={() => actions.onFilter("all")}
          >
            {STRINGS.menu.viewAll}
          </Dropdown.Item>
          <Dropdown.Item
            className="menu-item"
            disabled={!hasMedia}
            onSelect={() => actions.onFilter("image")}
          >
            {STRINGS.menu.viewPhotos}
          </Dropdown.Item>
          <Dropdown.Item
            className="menu-item"
            disabled={!hasMedia}
            onSelect={() => actions.onFilter("video")}
          >
            {STRINGS.menu.viewVideos}
          </Dropdown.Item>
          <Dropdown.Item
            className="menu-item"
            disabled={!hasMedia}
            onSelect={actions.onImport}
          >
            {STRINGS.menu.importMedia}
          </Dropdown.Item>

          <Dropdown.Separator className="menu-sep" />

          {/* Duplica el botón de la banda alta, y eso está bien: un menú
              que repite lo que hay en pantalla es lo normal desde que
              existen los menús, y esta entrada además dice cómo se llama
              lo que hace ese cuadradito. */}
          <Dropdown.Item className="menu-item" onSelect={actions.onFullSize}>
            {STRINGS.menu.fullSize}
          </Dropdown.Item>
          <Dropdown.Item className="menu-item" onSelect={actions.onSettings}>
            {STRINGS.menu.settings}
          </Dropdown.Item>
          {/* Las dos superficies dicen lo mismo. Que el orbe se quedara
              sin Cache y Diagnostics es como se empieza a tener dos
              menús distintos que hay que mantener por separado. */}
          <Dropdown.Item className="menu-item" onSelect={actions.onCache}>
            {STRINGS.menu.cache}
          </Dropdown.Item>
          <Dropdown.Item className="menu-item" onSelect={actions.onDiagnostics}>
            {STRINGS.menu.diagnostics}
          </Dropdown.Item>
          <Dropdown.Item className="menu-item" onSelect={actions.onExit}>
            {STRINGS.menu.exit}
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
