import * as Menubar from "@radix-ui/react-menubar";

import "./ShellMenu.css";

import { STRINGS } from "../strings";

/* ═══════════════════════════════════════════════════════════════════════
 * ShellMenu — la barra de menús, como en la referencia WMP9.
 *
 * Vive **dentro** de la carcasa. No es una barra de menús del sistema
 * colgada de un marco, porque no hay marco: la ventana sigue siendo
 * `decorations: false` y la silueta sigue sin ser rectangular.
 *
 * Radix pone el comportamiento y **ni un píxel**: recorrer la barra con
 * las flechas, abrir el siguiente menú al pasar por encima con uno ya
 * abierto, `Escape`, cerrar al hacer clic fuera y devolver el foco. Eso
 * a mano son doscientas líneas y se hace mal. Todo el aspecto sale de
 * `ShellMenu.css` y de los tokens; de Radix no se importa CSS.
 *
 * Presentación pura, como el resto de `components/`: recibe qué hacer y
 * no sabe qué significa.
 * ═══════════════════════════════════════════════════════════════════════ */

export interface ShellMenuActions {
  onOpenFolder: () => void;
  /** Escanea la tarjeta detectada. SPEC §21. */
  onOpenCamera: () => void;
  onRescan: () => void;
  onImport: () => void;
  onSettings: () => void;
  /** Tools → Cache y Tools → Diagnostics. `SPEC.md` §21. */
  onCache: () => void;
  onDiagnostics: () => void;
  /** Solo lo usa el menú del orbe: ver `ShellChrome`. */
  onFullSize: () => void;
  onExit: () => void;
  onFilter: (filter: "all" | "image" | "video") => void;
}

/** Una entrada. Deshabilitada cuando todavía no puede hacer nada. */
function Item({
  label,
  onSelect,
  disabled,
}: {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
}) {
  return (
    <Menubar.Item className="menu-item" disabled={disabled} onSelect={onSelect}>
      {label}
    </Menubar.Item>
  );
}

export default function ShellMenu({
  actions,
  hasMedia,
  hasCard,
}: {
  actions: ShellMenuActions;
  hasMedia: boolean;
  hasCard: boolean;
}) {
  return (
    <Menubar.Root className="menu-bar">
      <Menubar.Menu>
        <Menubar.Trigger className="menu-title">{STRINGS.menu.file}</Menubar.Trigger>
        <Menubar.Portal>
          <Menubar.Content className="menu-pop" align="start" sideOffset={2}>
            <Item label={STRINGS.menu.open} onSelect={actions.onOpenFolder} />
            {/* SPEC §21. Se apaga cuando no hay ninguna tarjeta puesta, en
                vez de esconderse: una entrada que aparece y desaparece
                del menú según lo que haya enchufado es un menú que no se
                puede aprender. */}
            <Item
              label={STRINGS.menu.openCamera}
              onSelect={actions.onOpenCamera}
              disabled={!hasCard}
            />
            <Item
              label={STRINGS.menu.importMedia}
              onSelect={actions.onImport}
              disabled={!hasMedia}
            />
            <Menubar.Separator className="menu-sep" />
            <Item label={STRINGS.menu.exit} onSelect={actions.onExit} />
          </Menubar.Content>
        </Menubar.Portal>
      </Menubar.Menu>

      <Menubar.Menu>
        <Menubar.Trigger className="menu-title">{STRINGS.menu.view}</Menubar.Trigger>
        <Menubar.Portal>
          <Menubar.Content className="menu-pop" align="start" sideOffset={2}>
            {/* Ya no se apagan sin archivos: llevan a la biblioteca, que
                sin fuente explica que falta. Apagarlas mientras el riel
                ensena esas mismas tres pestanas encendidas eran dos
                mandos para lo mismo que no se ponian de acuerdo. */}
            <Item label={STRINGS.menu.viewAll} onSelect={() => actions.onFilter("all")} />
            <Item label={STRINGS.menu.viewPhotos} onSelect={() => actions.onFilter("image")} />
            <Item label={STRINGS.menu.viewVideos} onSelect={() => actions.onFilter("video")} />
          </Menubar.Content>
        </Menubar.Portal>
      </Menubar.Menu>

      <Menubar.Menu>
        <Menubar.Trigger className="menu-title">{STRINGS.menu.tools}</Menubar.Trigger>
        <Menubar.Portal>
          <Menubar.Content className="menu-pop" align="start" sideOffset={2}>
            <Item
              label={STRINGS.menu.rescan}
              onSelect={actions.onRescan}
              disabled={!hasMedia}
            />
            <Menubar.Separator className="menu-sep" />
            {/* Sin deshabilitar: los ajustes se abren siempre, y hace
                falta que sea así — el riel solo aparece con algo
                escaneado, así que recién abierto este es el único camino
                a SETTINGS. */}
            <Item label={STRINGS.menu.settings} onSelect={actions.onSettings} />
            <Item label={STRINGS.menu.cache} onSelect={actions.onCache} />
            <Item label={STRINGS.menu.diagnostics} onSelect={actions.onDiagnostics} />
          </Menubar.Content>
        </Menubar.Portal>
      </Menubar.Menu>

      <Menubar.Menu>
        <Menubar.Trigger className="menu-title">{STRINGS.menu.help}</Menubar.Trigger>
        <Menubar.Portal>
          <Menubar.Content className="menu-pop" align="start" sideOffset={2}>
            {/* Sin acción todavía: no hay pantalla de "acerca de". Se
                deshabilita en vez de fingir que abre algo. */}
            <Item label={STRINGS.menu.about} onSelect={() => {}} disabled />
          </Menubar.Content>
        </Menubar.Portal>
      </Menubar.Menu>
    </Menubar.Root>
  );
}
