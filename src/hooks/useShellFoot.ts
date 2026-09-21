/* Lo que dicen la franja de estado y la barra de transporte.
 *
 * Fuera de `App.tsx` por la regla de las 80 líneas, como el menú y el
 * riel. Compone cadenas ya formateadas para que `StatusStrip` y
 * `TransportBar` sigan siendo presentación pura.
 */

import { useMemo } from "react";

import { useImportRun } from "../store/importRun";
import { useLibrary } from "../store/library";
import { formatSize, STRINGS } from "../strings";

export interface ShellFoot {
  status: string;
  counts?: string;
  totalLabel?: string;
  totalValue?: string;
  running: boolean;
  /** 0–1, o `null` si no hay nada en curso. */
  progress: number | null;
  readout?: string;
}

export function useShellFoot(): ShellFoot {
  const state = useLibrary((s) => s.status);
  const items = useLibrary((s) => s.items);
  const totals = useLibrary((s) => s.totals);

  /* La copia manda sobre el escaneo. El pie es donde el aparato dice qué
   * está haciendo AHORA, y mientras copiaba se quedaba anunciando
   * SCAN COMPLETE, que es lo que había hecho antes. */
  const run = useImportRun((s) => s.status);
  const done = useImportRun((s) => s.done);
  const runTotal = useImportRun((s) => s.total);
  const runBytes = useImportRun((s) => s.bytes);

  return useMemo(() => {
    if (run === "running") {
      return {
        status: STRINGS.import.copying,
        counts: `${done} / ${runTotal}`,
        totalLabel: STRINGS.foot.total,
        totalValue: formatSize(runBytes),
        running: true,
        /* Aquí SÍ hay fracción, al revés que en el escaneo: la
         * importación conoce su total desde el primer archivo porque el
         * plan ya está calculado. */
        progress: runTotal === 0 ? 0 : done / runTotal,
        readout: formatSize(runBytes),
      };
    }

    if (state === "idle") {
      return { status: STRINGS.foot.idle, running: false, progress: null };
    }

    const photos = items.filter((item) => item.kind === "image").length;
    const videos = items.filter((item) => item.kind === "video").length;
    const running = state === "scanning";

    const status =
      state === "scanning"
        ? STRINGS.scan.scanning
        : state === "cancelled"
          ? STRINGS.scan.cancelled
          : STRINGS.scan.complete;

    /* Mientras escanea no se sabe el total, así que no hay fracción que
     * enseñar: la barra se queda al 100 % en marcha, que es el gesto de
     * "trabajando" sin mentir sobre cuánto falta. El progreso real por
     * fracción llega con la importación, que sí conoce su total. */
    return {
      status,
      counts: `${photos} ${STRINGS.foot.photos} • ${videos} ${STRINGS.foot.videos}`,
      totalLabel: `${STRINGS.foot.total}: ${totals.files}`,
      totalValue: formatSize(totals.bytes),
      running,
      progress: running ? 1 : null,
      readout: formatSize(totals.bytes),
    };
  }, [done, items, run, runBytes, runTotal, state, totals]);
}
