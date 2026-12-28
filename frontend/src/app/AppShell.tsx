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
import Toolbar from "../shell/chrome/Toolbar";
import StageHeader from "../shell/stage/StageHeader";
import StatusStrip from "../shell/status/StatusStrip";
import TransportBar from "../shell/transport/TransportBar";
import { useDriveWatch } from "../features/source/useDriveWatch";
import { useDropTarget } from "../features/source/useDropTarget";
import { usePicturePrefetch } from "../features/viewer/usePicture";
import { useShellFoot } from "./useShellFoot";
import { useShellMenu } from "./useShellMenu";
import { useScan } from "../features/source/useScan";
import { useShellRail } from "./useShellRail";
import { cameraCards } from "../services/drives";
import { useDrives } from "../store/drives";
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
  const menu = useShellMenu();
  const mode = useWindow((s) => s.mode);
  const enterFull = useWindow((s) => s.enterFull);
  const foot = useShellFoot();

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

  /* Si hay una tarjeta puesta. Lo leen las dos superficies de menú para
   * apagar `Open Camera` cuando no hay nada que abrir. */
  const hasCard = useDrives((s) => cameraCards(s.drives).length > 0);

  /* Soltar sobre la ventana. Se monta en el chasis y no en una vista
   * porque la ventana ENTERA es la zona de soltar: pedirle al usuario que
   * apunte al escenario para soltar una carpeta sería una puntería que
   * nadie tiene por qué tener.
   *
   * Los errores se muestran en Notice sobre el escenario. */
  const { openDropped } = useScan();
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
  const header = (
    <>
      <Notice />
      {root !== null && view !== "settings" && view !== "cache" && <StageHeader path={root} />}
    </>
  );

  return (
    <Casing
      mode={mode}
      fullscreen={fullscreen}
      readout={statusVisible || (filmstripVisible && !fullscreen)}
      side={cardInfoVisible}
      /* En la ventana pequeña, doble clic en la carcasa la lleva a tamaño
         completo. Una orden con dirección y no un cambio alterno: la zona
         de arrastre de Tauri trae su propio doble clic, y dos alternos
         seguidos se anulan. */
      onBackdropDoubleClick={mode === "min" ? enterFull : undefined}
      contents={{
        title: <TitleBar />,
        windowButtons: <WindowButtons />,
        menu: <MenuBar actions={menu} hasMedia={hasMedia} hasCard={hasCard} />,
        /* En la ventana pequeña el orbe es el único acceso al menú; a
           tamaño completo ya está la barra y vuelve a ser solo identidad. */
        orb: mode === "min"
          ? <OrbMenu actions={menu} hasMedia={hasMedia} hasCard={hasCard} />
          : <span className="app-orb" data-tauri-drag-region aria-hidden="true" />,
        toolbar: <Toolbar tabs={tabs} active={active} onSelect={select} hasMedia={hasMedia} />,
        tiles: <RailTiles tabs={tabs} />,
        rail: <LibraryRail tabs={tabs} active={active} onSelect={select} icons={mode === "full"} />,
        stage: (
          <>
            {/* A pantalla completa se mira la foto: la cabecera se queda
                con la carcasa. */}
            <Stage dropping={drop.over} header={fullscreen ? undefined : header}>{children}</Stage>
            {!cardInfoVisible && !fullscreen && <SideToggle open={false} onToggle={toggleCardInfo} />}
          </>
        ),
        side: <SidePanel label={STRINGS.meta.card} onClose={toggleCardInfo}><CardInfo /></SidePanel>,
        status: (
          <>
            {statusVisible && (
              <StatusStrip
                status={foot.status}
                counts={foot.counts}
                totalLabel={foot.totalLabel}
                totalValue={foot.totalValue}
                lit={foot.running}
              />
            )}
            <Outlet name="status" />
          </>
        ),
        transport: <TransportDock>
          <TransportBar
            progress={foot.progress}
            playing={foot.playing}
            onPlay={foot.onPlay}
            onStop={foot.onStop}
            onPrevious={foot.onPrevious}
            onNext={foot.onNext}
            onRewind={foot.onRewind}
            onForward={foot.onForward}
            onSeek={foot.onSeek}
            volume={foot.volume}
            muted={foot.muted}
            onVolume={foot.onVolume}
            onToggleMute={foot.onToggleMute}
            playLabel={foot.playing === true ? STRINGS.foot.pause : STRINGS.foot.play}
            stopLabel={STRINGS.foot.stop}
            previousLabel={STRINGS.foot.previousFile}
            nextLabel={STRINGS.foot.nextFile}
            rewindLabel={STRINGS.foot.rewind}
            forwardLabel={STRINGS.foot.forward}
            seekLabel={STRINGS.foot.seek}
            volumeLabel={STRINGS.foot.volume}
            muteLabel={STRINGS.foot.mute}
            unmuteLabel={STRINGS.foot.unmute}
          />
        </TransportDock>,
        brand: <img className="brand" src="/icon.png" alt="CyberView" />,
      }}
    />
  );
}
