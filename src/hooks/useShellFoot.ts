/* Lo que dicen la franja de estado y la barra de transporte.
 *
 * Fuera de `App.tsx` por la regla de las 80 líneas, como el menú y el
 * riel. Compone cadenas ya formateadas para que `StatusStrip` y
 * `TransportBar` sigan siendo presentación pura.
 */

import { useMemo } from "react";

import { useImportRun } from "../store/importRun";
import { useLibrary } from "../store/library";
import { usePlayback } from "../store/playback";
import { formatDuration, formatSize, STRINGS } from "../strings";

export interface ShellFoot {
  status: string;
  counts?: string;
  totalLabel?: string;
  totalValue?: string;
  running: boolean;
  /** 0–1, o `null` si no hay nada en curso. */
  progress: number | null;
  readout?: string;
  /** Con un vídeo abierto, el pomo y la barra dejan de ser una lectura. */
  playing?: boolean;
  onPlay?: () => void;
  onSeek?: (fraction: number) => void;
}

export function useShellFoot(): ShellFoot {
  const state = useLibrary((s) => s.status);
  const items = useLibrary((s) => s.items);
  const totals = useLibrary((s) => s.totals);

  /* El orden de precedencia del pie: reproducción, luego copia, luego
   * escaneo. Es "qué está haciendo el aparato AHORA", de lo más inmediato
   * a lo más de fondo. Un vídeo sonando mientras el pie anuncia
   * SCAN COMPLETE sería el mismo error que antes hacía la importación. */
  const active = usePlayback((s) => s.active);
  const playing = usePlayback((s) => s.playing);
  const position = usePlayback((s) => s.position);
  const length = usePlayback((s) => s.duration);
  const toggle = usePlayback((s) => s.toggle);
  const seekTo = usePlayback((s) => s.seekTo);

  const run = useImportRun((s) => s.status);
  const done = useImportRun((s) => s.done);
  const runTotal = useImportRun((s) => s.total);
  const runBytes = useImportRun((s) => s.bytes);

  return useMemo(() => {
    if (active) {
      return {
        /* Sin recuentos ni totales: son de la tarjeta, y aquí el pie
         * habla de este vídeo. Dejarlos sería mezclar dos temas en la
         * misma franja. */
        status: playing ? STRINGS.foot.playing : STRINGS.foot.paused,
        counts: `${formatDuration(position)} / ${formatDuration(length)}`,
        running: playing,
        progress: length === 0 ? 0 : position / length,
        readout: formatDuration(length - position),
        playing,
        onPlay: toggle,
        onSeek: seekTo,
      };
    }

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
  }, [
    active,
    done,
    items,
    length,
    playing,
    position,
    run,
    runBytes,
    runTotal,
    seekTo,
    state,
    toggle,
    totals,
  ]);
}
