import { useCallback, type ReactNode } from "react";

import CardInfo from "../features/details/CardInfo";
import OrbMenu from "../shell/chrome/OrbMenu";
import Notice from "../shell/stage/Notice";
import MenuBar from "../shell/chrome/MenuBar";
import Casing from "../shell/casing/Casing";
import TitleBar from "../shell/chrome/TitleBar";
import LibraryRail from "../shell/rail/LibraryRail";
import RailTiles from "../shell/rail/RailTiles";
import WindowButtons from "../shell/chrome/WindowButtons";
import SidePanel, { SideToggle } from "../shell/side/SidePanel";
import Stage from "../shell/stage/Stage";
import TransportDock from "../shell/transport/TransportDock";
import { Outlet } from "../ui/Outlet";
import { usePointerLight } from "../ui/usePointerLight";
import Toolbar from "../shell/chrome/Toolbar";
import SearchBox from "../shell/chrome/SearchBox";
import BrandMark from "../ui/BrandMark";
import StageHeader from "../shell/stage/StageHeader";
import { useAutoOpen } from "../features/source/useAutoOpen";
import { useDriveWatch } from "../features/source/useDriveWatch";
import { useDropTarget } from "../features/source/useDropTarget";
import { usePicturePrefetch } from "../features/viewer/usePicture";
import { Status, Transport } from "./Foot";
import ContextMenu from "./ContextMenu";
import { useCommands } from "./useCommands";
import { useLaunch } from "./useLaunch";
import { useShortcuts } from "./useShortcuts";
import { useScan } from "../features/source/useScan";
import { useShellRail } from "./useShellRail";
import { useLibrary } from "../store/library";
import { useUi } from "../store/ui";
import { useWindow } from "../store/window";
import { STRINGS } from "../strings";

/* ═══════════════════════════════════════════════════════════════════════
 * AppShell — el aparato entero, menos lo que se enseña dentro.
 *
 * Vive aquí y no en `App.tsx` por la regla de las 80 líneas, y esta vez
 * la regla señalaba algo más que longitud: componer el chasis —silueta,
 * bandas, orbe, riel, panel, pie— **no es elegir vista**. Son dos
 * trabajos, y App solo tiene que hacer el segundo.
 *
 * Todo lo que cambia entre modo mínimo y completo se decide aquí, en un
 * sitio, en vez de repartido por la aplicación.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function AppShell({ children }: { children: ReactNode }) {
  const hasMedia = useLibrary((s) => s.items.length > 0);
  const root = useLibrary((s) => s.root);
  const view = useUi((s) => s.view);
  const fullscreen = useWindow((s) => s.fullscreen);
  const statusVisible = useUi((s) => s.statusVisible);
  const filmstripVisible = useUi((s) => s.filmstripVisible);
  const cardInfoVisible = useUi((s) => s.cardInfoVisible);
  const setCardInfoVisible = useUi((s) => s.setCardInfoVisible);
  const { tabs, active, select } = useShellRail(hasMedia);
  const commands = useCommands();
  useShortcuts(commands);
  useLaunch();
  const orbLight = usePointerLight();
  const mode = useWindow((s) => s.mode);
  const toggleSize = useWindow((s) => s.toggleSize);

  /* El latido de las unidades, montado aquí y no en la pantalla de
   * origen: el menú `Open Camera` también lo lee, y ese sigue existiendo
   * cuando aquella ya no está. */
  useDriveWatch();

  /* La copia de un vídeo, adelantada al momento de SELECCIONARLO.
   *
   * Se monta en el chasis y no en la cuadrícula porque la selección
   * también se mueve desde el visor y desde los botones del pie, y
   * porque la cuadrícula está virtualizada: un efecto en una celda se
   * va con la celda en cuanto se hace scroll. */
  usePicturePrefetch();

  /* Soltar sobre la ventana. Se monta en el chasis y no en una vista
   * porque la ventana ENTERA es la zona de soltar: pedirle al usuario que
   * apunte al escenario para soltar una carpeta sería una puntería que
   * nadie tiene por qué tener.
   *
   * Los errores se muestran en Notice sobre el escenario. */
  const { openDropped, openSource } = useScan();
  useAutoOpen(openSource);
  const drop = useDropTarget(useCallback((paths) => void openDropped(paths), [openDropped]));

  /* El chasis está ENTERO desde el primer segundo.
   *
   * Aquí ponía que sin datos no se enseñan, "una fila de pestañas
   * muertas es peor que nada", y el riel, la barra de herramientas y el
   * panel derecho aparecían al escanear. El efecto era el contrario del
   * buscado: elegir una carpeta no cambiaba lo que se enseña, cambiaba la
   * FORMA del aparato — media aplicación se montaba de golpe delante del
   * usuario. Un aparato no cambia de forma; lo que cambia es lo que
   * marcan sus indicadores.
   *
   * Y las pestañas no están muertas: llevan a la biblioteca, que sin
   * archivos explica qué falta. La única que se apaga es IMPORT, porque
   * importar cero archivos no es una pantalla. */

  const toggleCardInfo = () => setCardInfoVisible(!cardInfoVisible);

  /* La ruta encabeza lo que SALE de esa carpeta. Sobre SETTINGS se leía
   * como si los ajustes fueran de esa tarjeta, y CACHE es del programa
   * entero. DIAGNOSTICS sí la lleva: enseña qué pasó al escanearla. */
  const showsPath = root !== null && view !== "settings" && view !== "cache" && view !== "about" && view !== "welcome" && view !== "shortcuts";
  const header = (
    <>
      <Notice />
      {showsPath && <StageHeader path={root} />}
    </>
  );

  return (
    <Casing
      mode={mode}
      fullscreen={fullscreen}
      readout={statusVisible || (filmstripVisible && !fullscreen)}
      side={cardInfoVisible}
      onToggleSize={toggleSize}
      contents={{
        title: <TitleBar />,
        windowButtons: <WindowButtons />,
        menu: <MenuBar commands={commands} />,
        /* En la ventana pequeña el orbe es el único acceso al menú; a
           tamaño completo ya está la barra y vuelve a ser solo identidad. */
        orb: mode === "min"
          ? <OrbMenu commands={commands} />
          : <span className="app-orb" data-tauri-drag-region aria-hidden="true" {...orbLight} />,
        toolbar: <Toolbar />,
        search: <SearchBox hasMedia={hasMedia} />,
        tiles: <RailTiles tabs={tabs} active={active} onSelect={select} />,
        rail: <LibraryRail tabs={tabs} active={active} onSelect={select} icons={mode === "full"} />,
        stage: (
          <>
            <ContextMenu commands={commands} />
            {/* A pantalla completa se mira la foto: la cabecera se queda
                con la carcasa. */}
            <Stage view={view} dropping={drop.over} marks={view === "about" || view === "welcome" || (view === "home" && !showsPath)} header={fullscreen ? undefined : header}>{children}</Stage>
            {!cardInfoVisible && !fullscreen && <SideToggle open={false} onToggle={toggleCardInfo} />}
          </>
        ),
        side: <SidePanel label={STRINGS.meta.card} onClose={toggleCardInfo}><CardInfo /></SidePanel>,
        status: (
          <>
            {statusVisible && <Status />}
            <Outlet name="status" />
          </>
        ),
        transport: <TransportDock><Transport /></TransportDock>,
        brand: <BrandMark label={STRINGS.app.name} />,
      }}
    />
  );
}
