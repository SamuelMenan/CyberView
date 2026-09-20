/* Lo que dicen la franja de estado y la barra de transporte.
 *
 * Fuera de `App.tsx` por la regla de las 80 líneas, como el menú y el
 * riel. Compone cadenas ya formateadas para que `StatusStrip` y
 * `TransportBar` sigan siendo presentación pura.
 */

import { useMemo } from "react";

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

  return useMemo(() => {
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
  }, [items, state, totals]);
}
