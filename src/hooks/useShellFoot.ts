/* Lo que dicen la franja de estado y la barra de transporte.
 *
 * Fuera de `App.tsx` por la regla de las 80 líneas, como el menú y el
 * riel. Compone cadenas ya formateadas para que `StatusStrip` y
 * `TransportBar` sigan siendo presentación pura.
 */

import { useMemo } from "react";

import { useImportRun } from "../store/importRun";
import { useLibrary } from "../store/library";
import { usePlayable } from "../store/playable";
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
  /** El mando del volumen, solo con vídeo abierto. */
  volume?: number;
  muted?: boolean;
  onVolume?: (value: number) => void;
  onToggleMute?: () => void;
}

export function useShellFoot(): ShellFoot {
  const state = useLibrary((s) => s.status);
  const items = useLibrary((s) => s.items);
  const totals = useLibrary((s) => s.totals);

  /* El orden de precedencia del pie: preparar la imagen de un vídeo,
   * reproducir, copiar, escanear. Es "qué está haciendo el aparato
   * AHORA", de lo más inmediato a lo más de fondo. Un vídeo sonando
   * mientras el pie anuncia SCAN COMPLETE sería el mismo error que antes
   * hacía la importación. */
  const active = usePlayback((s) => s.active);
  const playing = usePlayback((s) => s.playing);
  const position = usePlayback((s) => s.position);
  const length = usePlayback((s) => s.duration);
  const toggle = usePlayback((s) => s.toggle);
  const seekTo = usePlayback((s) => s.seekTo);
  const volume = usePlayback((s) => s.volume);
  const muted = usePlayback((s) => s.muted);
  const setVolume = usePlayback((s) => s.setVolume);
  const toggleMute = usePlayback((s) => s.toggleMute);

  /* Convertir un vídeo para poder verlo va por DELANTE de reproducirlo:
   * mientras dura, es lo que el aparato está haciendo, y el pie dice qué
   * está haciendo el aparato ahora. */
  const preparing = usePlayable((s) => s.status === "preparing");
  const prepared = usePlayable((s) => s.fraction);

  const run = useImportRun((s) => s.status);
  const done = useImportRun((s) => s.done);
  const runTotal = useImportRun((s) => s.total);
  const runBytes = useImportRun((s) => s.bytes);

  return useMemo(() => {
    if (preparing) {
      return {
        status: STRINGS.foot.preparing,
        counts: `${Math.round(prepared * 100)}%`,
        running: true,
        progress: prepared,
      };
    }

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
        volume,
        muted,
        onVolume: setVolume,
        onToggleMute: toggleMute,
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

    const base =
      state === "scanning"
        ? STRINGS.scan.scanning
        : state === "cancelled"
          ? STRINGS.scan.cancelled
          : STRINGS.scan.complete;

    /* "SCAN COMPLETE — 3 folders skipped".
     *
     * `PLAN.md` §6 lo promete literalmente y la franja no lo decía: el
     * número se contaba, se guardaba y solo se veía en la pantalla de
     * origen, que a estas alturas ya no está. Un escaneo que se saltó
     * carpetas y no lo dice es un escaneo que miente por omisión — el
     * usuario importaría creyendo que lo tiene todo.
     *
     * Mientras escanea no se añade: el número aún sube, y verlo cambiar
     * al lado de SCANNING no informa de nada. */
    const status =
      !running && totals.skipped > 0
        ? `${base} — ${totals.skipped} ${STRINGS.scan.skipped}`
        : base;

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
    muted,
    playing,
    position,
    prepared,
    preparing,
    run,
    runBytes,
    runTotal,
    seekTo,
    setVolume,
    state,
    toggle,
    toggleMute,
    totals,
    volume,
  ]);
}
