import { useCallback, useState } from "react";

import "./HomeView.css";

import { useScan } from "../hooks/useScan";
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

  /* El error del comando se muestra tal cual: Rust ya garantiza que es
   * una frase humana. Traducirlo por su `code` llegará con el español. */
  const [error, setError] = useState<CvErrorPayload | null>(null);

  const handleError = useCallback((next: CvErrorPayload) => setError(next), []);
  const { pickAndScan, cancel } = useScan(handleError);
  const setView = useUi((s) => s.setView);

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
          <p className="home-title">{STRINGS.home.title}</p>
          <p className="home-hint">{STRINGS.home.hint}</p>
        </>
      ) : (
        <>
          <p className={scanning ? "home-status is-running" : "home-status"}>{statusLabel}</p>
          {root !== null && <p className="home-root">{root}</p>}

          <div className="home-readout cv-in">
            <span className="home-key">{STRINGS.readout.files}</span>
            <span className="home-val">{totals.files}</span>

            <span className="home-key">{STRINGS.readout.folders}</span>
            <span className="home-val">{totals.dirs}</span>

            <span className="home-key">{STRINGS.readout.size}</span>
            <span className="home-val">{formatSize(totals.bytes)}</span>

            {totals.skipped > 0 && (
              <>
                <span className="home-key">{STRINGS.readout.skipped}</span>
                <span className="home-val">{totals.skipped}</span>
              </>
            )}
          </div>
        </>
      )}

      {error !== null && <p className="home-hint">{error.message}</p>}

      <div className="home-actions">
        <button
          type="button"
          className="home-btn cv-out"
          onClick={scanning ? () => void cancel() : choose}
        >
          {scanning ? STRINGS.scan.cancel : STRINGS.home.choose}
        </button>

        {!scanning && items.length > 0 && (
          <button type="button" className="home-btn cv-out" onClick={() => setView("library")}>
            {STRINGS.library.view}
          </button>
        )}
      </div>
    </div>
  );
}
