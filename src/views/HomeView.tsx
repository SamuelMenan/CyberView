import { useCallback, useMemo, useState } from "react";

import "./HomeView.css";

import CameraCard from "../components/CameraCard";
import { useScan } from "../hooks/useScan";
import { cameraCards } from "../services/drives";
import { useDrives } from "../store/drives";
import { useLibrary } from "../store/library";
import { useUi } from "../store/ui";
import { formatSize, STRINGS } from "../strings";
import type { CvErrorPayload } from "../types/ipc";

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
  const cameraModel = useLibrary((s) => s.cameraModel);

  /* El error del comando se muestra tal cual: Rust ya garantiza que es
   * una frase humana. Traducirlo por su `code` llegará con el español. */
  const [error, setError] = useState<CvErrorPayload | null>(null);

  const handleError = useCallback((next: CvErrorPayload) => setError(next), []);
  const { openSource, pickAndScan, cancel } = useScan(handleError);
  const setView = useUi((s) => s.setView);

  /* Las tarjetas detectadas. El store lo llena `useDriveWatch`, montado
   * en el chasis: esta pantalla solo lee. */
  const drives = useDrives((s) => s.drives);
  const cards = useMemo(() => cameraCards(drives), [drives]);

  const open = useCallback(
    (path: string) => {
      setError(null);
      void openSource(path);
    },
    [openSource],
  );

  const scanning = status === "scanning";

  const choose = useCallback(() => {
    setError(null);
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
          {cards.length > 0 ? (
            <div className="home-cards">
              {cards.map((drive) => (
                <CameraCard
                  key={drive.mount}
                  drive={drive}
                  model={cameraModel}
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
          <p className={scanning ? "home-status is-running" : "home-status"}>{statusLabel}</p>
          {root !== null && <p className="home-root">{root}</p>}

          <div className="home-readout cv-well cv-in">
            <span className="cv-well-key">{STRINGS.readout.files}</span>
            <span className="cv-well-val">{totals.files}</span>

            <span className="cv-well-key">{STRINGS.readout.folders}</span>
            <span className="cv-well-val">{totals.dirs}</span>

            <span className="cv-well-key">{STRINGS.readout.size}</span>
            <span className="cv-well-val">{formatSize(totals.bytes)}</span>

            {totals.skipped > 0 && (
              <>
                <span className="cv-well-key">{STRINGS.readout.skipped}</span>
                <span className="cv-well-val">{totals.skipped}</span>
              </>
            )}
          </div>
        </>
      )}

      {/* En rojo y con `role="alert"`: era una pista más, del mismo color
          que el texto de ayuda, así que un fallo de lectura se leía como
          una instrucción. `--cv-red` y no `--cv-red-ink` porque esto cae
          sobre el escenario negro. */}
      {error !== null && (
        <p className="cv-err" role="alert">
          {error.message}
        </p>
      )}

      <div className="home-actions">
        <button
          type="button"
          className="cv-btn cv-out"
          onClick={scanning ? () => void cancel() : choose}
        >
          {scanning ? STRINGS.scan.cancel : STRINGS.home.choose}
        </button>

        {!scanning && items.length > 0 && (
          <button type="button" className="cv-btn cv-out" onClick={() => setView("library")}>
            {STRINGS.library.view}
          </button>
        )}
      </div>
    </div>
  );
}
