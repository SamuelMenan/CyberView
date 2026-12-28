import { useCallback, useEffect, useState } from "react";

import "./CacheView.css";

import { cacheReport, clearThumbCache, type CacheReport } from "../../services/cache";
import { formatSize, STRINGS } from "../../strings";
import type { CvErrorPayload } from "../../types/ipc";

/* ═══════════════════════════════════════════════════════════════════════
 * CacheView — Tools → Cache. `SPEC.md` §21 y §26.
 *
 * Enseña lo que ocupa la caché de miniaturas y ofrece vaciarla, que es
 * exactamente lo que pide `PLAN.md` §8.
 *
 * # Por qué solo las miniaturas
 *
 * Hay dos cachés. Las miniaturas se regeneran en milisegundos mirando la
 * galería y son las que crecen sin que nadie lo pida: 512 MB de
 * presupuesto. Las copias reproducibles cuestan minutos de conversión por
 * archivo y tienen el suyo, 4 GB, que se purga solo. Ofrecer un botón que
 * tira minutos de trabajo para recuperar espacio que el programa ya
 * administra sería ofrecer un error.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function CacheView() {
  const [report, setReport] = useState<CacheReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CvErrorPayload | null>(null);

  const refresh = useCallback(() => {
    cacheReport()
      .then(setReport)
      /* Sin Tauri —el `?demo=1` de Chrome— no hay nadie al otro lado, y
       * eso no es un fallo que enseñar: la pantalla se queda sin número.
       * Un error de comando sí se enseña. */
      .catch((rejection: CvErrorPayload) => setError(rejection));
  }, []);

  useEffect(refresh, [refresh]);

  const clear = useCallback(() => {
    setBusy(true);
    setError(null);

    clearThumbCache()
      .then(refresh)
      .catch((rejection: CvErrorPayload) => setError(rejection))
      .finally(() => setBusy(false));
  }, [refresh]);

  return (
    <div className="cache">
      <h1 className="cache-title">{STRINGS.cache.title}</h1>

      <div className="cache-well cv-well cv-in">
        <span className="cv-well-key">{STRINGS.cache.thumbs}</span>
        <span className="cv-well-val">
          {report === null ? "—" : formatSize(report.thumbs)}
        </span>

        <span className="cv-well-key">{STRINGS.cache.budget}</span>
        <span className="cv-well-val">
          {report === null ? "—" : formatSize(report.thumbsBudget)}
        </span>
      </div>

      {error !== null && (
        <p className="cv-err" role="alert">
          {error.message}
        </p>
      )}

      <p className="cache-hint">{STRINGS.cache.hint}</p>

      <button
        type="button"
        className="cv-btn cv-out"
        /* Se apaga con la caché ya vacía: un botón que no puede hacer
         * nada y aun así se deja pulsar enseña a desconfiar del resto. */
        disabled={busy || report === null || report.thumbs === 0}
        onClick={clear}
      >
        {busy ? STRINGS.cache.clearing : STRINGS.cache.clear}
      </button>
    </div>
  );
}
