import { useCallback, useEffect, useState } from "react";

import "./ImportView.css";

import { chooseFolder } from "../services/dialog";
import { defaultDestination, planImport } from "../services/import";
import { useLibrary } from "../store/library";
import { useUi } from "../store/ui";
import { formatSize, STRINGS } from "../strings";
import type { CvErrorPayload } from "../types/ipc";
import type { ImportEntry, ImportPlan, ImportStatus } from "../types/import";

/* Lo que va a pasar, antes de que pueda pasar.
 *
 * `PLAN.md` §10 parte la importación en dos fases y esta vista es la
 * primera: enseña el destino calculado de cada archivo y qué haría con
 * él. **Todavía no existe el código que copia**, y el botón lo dice en
 * vez de fingir lo contrario.
 *
 * Ese orden es deliberado. Poder mirar el plan mientras la capacidad de
 * escribir aún no existe es la única ocasión de revisar la aritmética de
 * rutas sin arriesgar un archivo.
 */

function statusLabel(status: ImportStatus): string {
  switch (status) {
    case "new":
      return STRINGS.import.statusNew;
    case "conflict":
      return STRINGS.import.statusConflict;
    case "identicalDuplicate":
      return STRINGS.import.statusDuplicate;
  }
}

/** La ruta sin la raíz común, que se repite en todas las filas. */
function relativeTo(root: string, destination: string): string {
  return destination.startsWith(root) ? destination.slice(root.length + 1) : destination;
}

function Row({ entry, root }: { entry: ImportEntry; root: string }) {
  return (
    <div className={`plan-row is-${entry.status}`}>
      <span className="plan-name">{entry.fileName}</span>
      <span className="plan-dest">{relativeTo(root, entry.destination)}</span>
      <span className="plan-size">{formatSize(entry.size)}</span>
      <span className="plan-status">{statusLabel(entry.status)}</span>
    </div>
  );
}

export default function ImportView() {
  const items = useLibrary((s) => s.items);
  const setView = useUi((s) => s.setView);

  const [destination, setDestination] = useState<string | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [error, setError] = useState<CvErrorPayload | null>(null);

  /* El destino sugerido se pide una vez al entrar. Es solo una
   * propuesta: `Pictures/CyberView` según `PLAN.md` §10. */
  useEffect(() => {
    let current = true;
    defaultDestination()
      .then((dir) => {
        if (current) setDestination(dir);
      })
      .catch((rejection: CvErrorPayload) => {
        if (current) setError(rejection);
      });

    return () => {
      current = false;
    };
  }, []);

  /* Cada vez que cambia el destino se recalcula. Es barato —no escribe
   * nada— y evita que el plan en pantalla describa otra carpeta. */
  useEffect(() => {
    if (destination === null || items.length === 0) return;

    let current = true;
    setError(null);

    planImport(
      items.map((item) => item.path),
      destination,
    )
      .then((next) => {
        if (current) setPlan(next);
      })
      .catch((rejection: CvErrorPayload) => {
        if (current) {
          setPlan(null);
          setError(rejection);
        }
      });

    return () => {
      current = false;
    };
  }, [destination, items]);

  const changeDestination = useCallback(() => {
    void chooseFolder()
      .then((folder) => {
        if (folder !== null) setDestination(folder);
      })
      .catch((rejection: CvErrorPayload) => setError(rejection));
  }, []);

  const totals = plan?.totals;

  return (
    <div className="import">
      <div className="import-bar">
        <button type="button" className="import-btn cv-out" onClick={() => setView("library")}>
          {STRINGS.import.back}
        </button>
        <h4 className="import-title">{STRINGS.import.title}</h4>
      </div>

      <div className="import-dest">
        <span className="import-key">{STRINGS.import.destination}</span>
        <span className="import-path">{destination ?? "—"}</span>
        <button type="button" className="import-btn cv-out" onClick={changeDestination}>
          {STRINGS.import.change}
        </button>
      </div>

      {error !== null && <p className="import-error">{error.message}</p>}

      {totals !== undefined && (
        <div className="import-totals cv-in">
          <span className="import-key">{STRINGS.import.newFiles}</span>
          <span className="import-val">{totals.new}</span>

          <span className="import-key">{STRINGS.import.conflicts}</span>
          <span className="import-val">{totals.conflicts}</span>

          <span className="import-key">{STRINGS.import.duplicates}</span>
          <span className="import-val">{totals.duplicates}</span>

          {totals.skipped > 0 && (
            <>
              <span className="import-key">{STRINGS.import.skipped}</span>
              <span className="import-val">{totals.skipped}</span>
            </>
          )}

          <span className="import-key">{STRINGS.import.toCopy}</span>
          <span className="import-val">{formatSize(totals.bytes)}</span>
        </div>
      )}

      {plan !== null && plan.entries.length > 0 ? (
        <div className="import-list">
          {plan.entries.map((entry) => (
            <Row key={entry.id} entry={entry} root={plan.destinationRoot} />
          ))}
        </div>
      ) : (
        <p className="import-empty">{STRINGS.import.empty}</p>
      )}

      {/* Deshabilitado y con el texto diciendo por qué. Un botón que
          promete copiar cuando el comando no existe sería una mentira
          especialmente fea en esta operación. */}
      <button type="button" className="import-btn cv-out" disabled>
        {STRINGS.import.pending}
      </button>
    </div>
  );
}
