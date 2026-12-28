import { useCallback, type ReactNode } from "react";

import CardInfo from "./CardInfo";
import MediaGlyph from "./MediaGlyph";
import LibraryRail from "./LibraryRail";
import OrbMenu from "./OrbMenu";
import ShellBody from "./ShellBody";
import ShellNotice from "./ShellNotice";
import ShellChrome from "./ShellChrome";
import ShellFrame from "./ShellFrame";
import ShellToolbar from "./ShellToolbar";
import StageHeader from "./StageHeader";
import StatusStrip from "./StatusStrip";
import TransportBar from "./TransportBar";
import { maximizeWindow } from "../services/window";
import { useDriveWatch } from "../hooks/useDriveWatch";
import { useDropTarget } from "../hooks/useDropTarget";
import { usePicturePrefetch } from "../hooks/usePicture";
import { useShellFoot } from "../hooks/useShellFoot";
import { useShellMenu } from "../hooks/useShellMenu";
import { useScan } from "../hooks/useScan";
import { useShellRail } from "../hooks/useShellRail";
import { useWindowMode } from "../hooks/useWindowMode";
import { cameraCards } from "../services/drives";
import { useDrives } from "../store/drives";
import { useLibrary } from "../store/library";
import { useUi } from "../store/ui";
import { STRINGS } from "../strings";

/* ═══════════════════════════════════════════════════════════════════════
 * Shell — el aparato entero, menos lo que se enseña dentro.
 *
 * Vive aquí y no en `App.tsx` por la regla de las 80 líneas, y esta vez
 * la regla señalaba algo más que longitud: componer el chasis —silueta,
 * bandas, orbe, riel, panel, pie— **no es elegir vista**. Son dos
 * trabajos, y App solo tiene que hacer el segundo.
 *
 * Todo lo que cambia entre modo mínimo y completo se decide aquí, en un
 * sitio, en vez de repartido por la aplicación.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function Shell({ children }: { children: ReactNode }) {
  const hasMedia = useLibrary((s) => s.items.length > 0);
  const root = useLibrary((s) => s.root);
  const view = useUi((s) => s.view);
  const fullscreen = useUi((s) => s.fullscreen);
  const statusVisible = useUi((s) => s.statusVisible);
  const filmstripVisible = useUi((s) => s.filmstripVisible);
  const cardInfoVisible = useUi((s) => s.cardInfoVisible);
  const setCardInfoVisible = useUi((s) => s.setCardInfoVisible);
  const { tabs, active, select } = useShellRail(hasMedia);
  const menu = useShellMenu();
  const mode = useWindowMode();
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
   * Los errores se muestran en ShellNotice sobre el escenario. */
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

  return (
    /* La pantalla completa va aparte del modo: el chasis se sigue
       montando entero —queda debajo del escenario, que lo tapa— y lo que
       cambia es que el escenario sube por encima de todo y la ventana
       deja de recortarse a la silueta. */
    <ShellFrame
      className={`app-shell${drop.over ? " is-drop" : ""}${statusVisible || (filmstripVisible && !fullscreen) ? " has-readout" : ""}`}
      mode={mode}
      fullscreen={fullscreen}
    >
      {/* Se arrastra desde TODO el chasis, por debajo de los controles:
          una tira fina la recorta la silueta. Ver `app-drag` en App.css.

          Y a tamaño mínimo, el doble clic lleva a completo. Ya no es el
          único camino —el botón está— pero se queda: es el gesto que
          quien usa Windows trae aprendido, y no cuesta un píxel.

          `maximizeWindow` y no un toggle, y el motivo no es de estilo:
          `data-tauri-drag-region` trae SU PROPIO doble clic que alterna
          maximizado. Hoy no se nota porque el permiso que necesita no
          está concedido, pero el día que alguien lo añada, dos toggles
          seguidos se cancelan y el gesto dejaría de hacer nada — un fallo
          mudo y desconcertante. Una orden con dirección da lo mismo se
          dispare una vez o dos.

          A tamaño completo no: ahí lo hace la franja de título, y que
          además lo hiciera el fondo sorprendería. */}
      <div
        className="app-drag"
        data-tauri-drag-region
        onDoubleClick={mode === "min" ? () => void maximizeWindow() : undefined}
      />

      <ShellChrome menu={menu} hasMedia={hasMedia} hasCard={hasCard} mode={mode} />

      {/* A tamaño mínimo el orbe es el único acceso al menú; a tamaño
          completo la barra ya está y vuelve a ser la identidad de la
          esquina, de ahí el `span` inerte. */}
      {mode === "min" ? (
        <OrbMenu actions={menu} hasMedia={hasMedia} hasCard={hasCard} />
      ) : (
        <span className="app-orb" aria-hidden="true" />
      )}

      {/* Los controles viven en la banda del orbe, no en una tira
          propia: ninguna referencia tiene barra de herramientas, pero el
          SPEC pide búsqueda y tamaños.

          Solo a tamaño completo. A tamaño mínimo la banda alta lleva el
          orbe y los botones de ventana y NADA MÁS —CLAUDE.md es explícito—
          y además el platillo del canto superior baja justo ahí: lo que se
          pusiera se lo comería la silueta. */}
      {mode === "full" && (
        <ShellToolbar
          tabs={tabs}
          active={active}
          onSelect={select}
          hasMedia={hasMedia}
        />
      )}

      <ShellBody
        rail={
          <LibraryRail
            tabs={tabs}
            active={active}
            onSelect={select}
            inlineIcons={mode === "full"}
          />
        }
        stageHeader={
          /* La ruta encabeza lo que SALE de esa carpeta. Sobre SETTINGS
             no encabeza nada: se leía como si los ajustes fueran de esa
             tarjeta. Y lo mismo vale para CACHE, que es del programa
             entero.

             DIAGNOSTICS sí la lleva, y ahí es al revés de útil: lo que
             enseña es justamente qué pasó al escanear ESA carpeta. */
          <><ShellNotice />{root !== null && view !== "settings" && view !== "cache" ? (
            <StageHeader path={root} />
          ) : null}</>
        }
        stage={children}
        side={cardInfoVisible ? <CardInfo /> : undefined}
        sideLabel={STRINGS.meta.card}
        sideToggle={
          <button
            type="button"
            className="body-side-toggle cv-out"
            aria-expanded={cardInfoVisible}
            aria-controls={cardInfoVisible ? "body-side-panel" : undefined}
            title={cardInfoVisible ? STRINGS.meta.hideCardInfo : STRINGS.meta.showCardInfo}
            aria-label={cardInfoVisible ? STRINGS.meta.hideCardInfo : STRINGS.meta.showCardInfo}
            onClick={() => setCardInfoVisible(!cardInfoVisible)}
          >
            <MediaGlyph name={cardInfoVisible ? "collapseSide" : "expandSide"} />
          </button>
        }
        status={statusVisible ? (
          <StatusStrip
            status={foot.status}
            counts={foot.counts}
            totalLabel={foot.totalLabel}
            totalValue={foot.totalValue}
            lit={foot.running}
          />
        ) : undefined}
        transport={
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
        }
        brand={mode === "min" ? (
          <img className="shell-brand" src="/icon.png" alt="CyberView" />
        ) : undefined}
      />
    </ShellFrame>
  );
}
