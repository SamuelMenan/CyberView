import { useCallback, useMemo } from "react";

import "./HomeView.css";

import SourceArt from "../shared/SourceArt";
import CameraCard from "./CameraCard";
import { useScan } from "./useScan";
import { cameraCards } from "../../services/drives";
import { useDrives } from "../../store/drives";
import { useLibrary } from "../../store/library";
import { useRecent } from "../../store/recent";
import { useUi } from "../../store/ui";
import Rolling from "../../ui/Rolling";
import { formatSize, STRINGS } from "../../strings";

/* La pantalla de origen: elegir carpeta y ver el escaneo.
 *
 * Ni un `invoke()` ni un nombre de evento. Pide `pickAndScan` y lee el
 * store; que por debajo haya cinco eventos y una suscripción filtrada no
 * es asunto suyo.
 */
export default function HomeView() {
  const status = useLibrary((s) => s.status);
  const root = useLibrary((s) => s.root);
  const totals = useLibrary((s) => s.totals);
  const items = useLibrary((s) => s.items);

  const { openSource, pickAndScan, cancel } = useScan();
  const setView = useUi((s) => s.setView);
  const recent = useRecent((s) => s.paths);

  /* Las tarjetas detectadas. El store lo llena `useDriveWatch`, montado
   * en el chasis: esta pantalla solo lee. */
  const drives = useDrives((s) => s.drives);
  const models = useDrives((s) => s.cameraModels);
  const cards = useMemo(() => cameraCards(drives), [drives]);

  const open = useCallback(
    (path: string) => {
      void openSource(path);
    },
    [openSource],
  );

  const scanning = status === "scanning";

  const choose = useCallback(() => {
    void pickAndScan();
  }, [pickAndScan]);

  const statusLabel =
    status === "scanning"
      ? STRINGS.scan.scanning
      : status === "cancelled"
        ? STRINGS.scan.cancelled
        : items.length === 0
          ? STRINGS.scan.empty
          : STRINGS.scan.complete;

  return (
    <div className="home">
      {status === "idle" ? (
        <>
          {/* La tarjeta manda sobre el mensaje vacío: si hay una puesta,
              decir NO SOURCE SELECTED encima sería el programa ignorando
              lo que tiene delante. Sin tarjeta, el mensaje de siempre. */}
          {/* Con dos tarjetas no cabe, y ya no hace falta explicar nada. */}
          {cards.length < 2 && <SourceArt connected={cards.length > 0} model={cards[0] && models[cards[0].mount]} />}
          {cards.length > 0 ? (
            <div className="home-cards">
              {cards.map((drive) => (
                <CameraCard
                  key={drive.mount}
                  drive={drive}
                  model={models[drive.mount]}
                  onOpen={open}
                />
              ))}
            </div>
          ) : (
            <>
              <p className="home-title">{STRINGS.home.title}</p>
              <p className="home-hint">{STRINGS.home.hint}</p>
            </>
          )}
        </>
      ) : (
        <>
          <p key={status} className={scanning ? "home-status is-running" : "home-status"}>{statusLabel}</p>
          {root !== null && <p className="home-root">{root}</p>}

          <div className="home-readout cv-well cv-in">
            <span className="cv-well-key">{STRINGS.readout.files}</span>
            <span className="cv-well-val"><Rolling value={totals.files} /></span>

            <span className="cv-well-key">{STRINGS.readout.folders}</span>
            <span className="cv-well-val"><Rolling value={totals.dirs} /></span>

            <span className="cv-well-key">{STRINGS.readout.size}</span>
            <span className="cv-well-val"><Rolling value={formatSize(totals.bytes)} /></span>

            {totals.skipped > 0 && (
              <>
                <span className="cv-well-key">{STRINGS.readout.skipped}</span>
                <span className="cv-well-val">{totals.skipped}</span>
              </>
            )}
          </div>
        </>
      )}


      <div className="home-actions">
        <button
          type="button"
          className="cv-btn"
          onClick={scanning ? () => void cancel() : choose}
        >
          {scanning ? STRINGS.scan.cancel : STRINGS.home.choose}
        </button>

        {!scanning && items.length > 0 && (
          <button type="button" className="cv-btn" onClick={() => setView("library")}>
            {STRINGS.library.view}
          </button>
        )}
      </div>
      {status === "idle" && recent.length > 0 && (
        <div className="home-recent">
          <span className="home-recent-title">{STRINGS.library.recent}</span>
          {recent.slice(0, 3).map((path) => (
            <button key={path} type="button" className="home-recent-path" title={path} onClick={() => open(path)}>{path}</button>
          ))}
        </div>
      )}
    </div>
  );
}
