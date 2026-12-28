import "./DiagnosticsView.css";

import { useLibrary } from "../../store/library";
import { STRINGS } from "../../strings";

/* ═══════════════════════════════════════════════════════════════════════
 * DiagnosticsView — Tools → Diagnostics. `SPEC.md` §21 y §28.
 *
 * # Para qué existe
 *
 * `SPEC.md` §28 fija la regla: al usuario se le dice "CyberView couldn't
 * access this folder", nunca un `EACCES`. Y añade que *technical
 * diagnostics may exist separately*. Esto es ese "separately".
 *
 * Sin esta pantalla, el programa calculaba dos cosas y las escondía:
 *
 *   - las **entradas saltadas**. `store/library.ts` las guarda una a una
 *     con su código desde el primer día, la franja de estado dice cuántas
 *     son, y cuáles eran no se podía ver en ninguna parte. Un escaneo que
 *     se saltó una carpeta y no dice cuál obliga a adivinar.
 *   - el **modelo de cámara**, que solo asomaba en el panel de la
 *     tarjeta y desaparecía al escanear una carpeta cualquiera.
 *
 * # Lo que NO enseña
 *
 * El `detail` de `CvError` —el texto crudo del sistema— **no cruza el
 * IPC**: `error.rs` tiene un `Serialize` escrito a mano con exactamente
 * dos campos para que no pueda escaparse, y hay un test que lo comprueba
 * variante por variante. Aquí llega el código, que es lo que sirve para
 * buscar, y la ruta, que es lo que el usuario reconoce.
 *
 * Traerse el `detail` hasta aquí pediría un canal aparte y volvería
 * discutible esa garantía. El día que haga falta, el sitio es un archivo
 * de log, no esta pantalla.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function DiagnosticsView() {
  const root = useLibrary((s) => s.root);
  const totals = useLibrary((s) => s.totals);
  const skipped = useLibrary((s) => s.skipped);
  const cameraModel = useLibrary((s) => s.cameraModel);

  /* Sin escaneo no hay nada que diagnosticar, y decirlo es mejor que
   * enseñar una tabla de ceros: un panel de ceros parece una avería. */
  if (root === null) {
    return (
      <div className="diag">
        <div className="cv-empty">
          <p className="cv-empty-title">{STRINGS.diagnostics.none}</p>
          <p className="cv-empty-sub">{STRINGS.diagnostics.noneHint}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="diag">
      <h1 className="diag-title">{STRINGS.diagnostics.title}</h1>

      <div className="diag-well cv-well cv-in">
        <span className="cv-well-key">{STRINGS.diagnostics.source}</span>
        <span className="cv-well-val diag-path">{root}</span>

        <span className="cv-well-key">{STRINGS.diagnostics.scanned}</span>
        <span className="cv-well-val">{totals.files}</span>

        <span className="cv-well-key">{STRINGS.diagnostics.skipped}</span>
        <span className="cv-well-val">{totals.skipped}</span>

        {/* La fila de la cámara se oculta si no se sabe, como hace la
            ficha EXIF: `PLAN.md` §9 — un panel corto parece correcto, uno
            lleno de guiones parece roto. */}
        {cameraModel !== null && (
          <>
            <span className="cv-well-key">{STRINGS.diagnostics.camera}</span>
            <span className="cv-well-val">{cameraModel}</span>
          </>
        )}
      </div>

      {skipped.length > 0 && (
        <>
          <h2 className="diag-sub">{STRINGS.diagnostics.entries}</h2>

          <ul className="diag-list cv-well cv-in">
            {skipped.map((entry, index) => (
              /* El índice en la clave porque la misma ruta puede fallar
                 dos veces con códigos distintos, y una ruta nula no es
                 clave de nada. La lista no se reordena ni se filtra, así
                 que el índice es estable mientras exista. */
              <li key={`${entry.path ?? "?"}-${entry.code}-${index}`} className="diag-entry">
                <span className="diag-code">{entry.code}</span>
                <span className="diag-path">{entry.path ?? "—"}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
