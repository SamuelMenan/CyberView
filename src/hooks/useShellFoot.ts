/* Lo que dicen la franja de estado y la barra de transporte.
 *
 * Fuera de `App.tsx` por la regla de las 80 líneas, como el menú y el
 * riel. Compone cadenas ya formateadas para que `StatusStrip` y
 * `TransportBar` sigan siendo presentación pura.
 */

import { useCallback, useMemo } from "react";

import { useReel } from "./useReel";
import { useImportRun } from "../store/importRun";
import { useLibrary } from "../store/library";
import { usePlayable } from "../store/playable";
import { SKIP_SECONDS, usePlayback } from "../store/playback";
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
  onStop?: () => void;
  onRewind?: () => void;
  onForward?: () => void;
  onSeek?: (fraction: number) => void;
  /**
   * Pasar de archivo. Fuera de la rama del vídeo: ver abajo.
   */
  onPrevious?: () => void;
  onNext?: () => void;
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
  const halt = usePlayback((s) => s.stop);
  const skip = usePlayback((s) => s.skip);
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

  /* Pasar de archivo, y **fuera de la rama del vídeo**.
   *
   * Es la diferencia entre una barra de transporte y un adorno: los demás
   * mandos necesitan un vídeo en marcha, o sea que están apagados casi
   * siempre —esto es un programa de fotos—, y estos dos valen mirando una
   * foto, en la biblioteca y con un escaneo a medias. Son el mismo verbo
   * que las flechas del teclado del visor, por el mismo carrete
   * (`useReel`) y con un botón delante.
   *
   * Sin nada a lo que ir salen apagados, que es lo que dice `canStep`. */
  const { step, canStep } = useReel();
  const goPrevious = useCallback(() => step(-1), [step]);
  const goNext = useCallback(() => step(1), [step]);
  const previous = canStep ? goPrevious : undefined;
  const next = canStep ? goNext : undefined;

  return useMemo(() => {
    /* Lo que vale en todas las ramas. Se compone al final de cada una
     * porque `progress` y `status` sí cambian, y estos dos no. */
    const walk = { onPrevious: previous, onNext: next };

    if (preparing) {
      return {
        ...walk,
        status: STRINGS.foot.preparing,
        counts: `${Math.round(prepared * 100)}%`,
        running: true,
        progress: prepared,
      };
    }

    if (active) {
      return {
        ...walk,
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
        /* Estos tres SÍ van dentro: paro y saltos sobre una foto no
         * significan nada, y un botón que no manda es un adorno. */
        onStop: halt,
        onRewind: () => skip(-SKIP_SECONDS),
        onForward: () => skip(SKIP_SECONDS),
        onSeek: seekTo,
        volume,
        muted,
        onVolume: setVolume,
        onToggleMute: toggleMute,
      };
    }

    if (run === "running") {
      return {
        ...walk,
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
      return { ...walk, status: STRINGS.foot.idle, running: false, progress: null };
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
      ...walk,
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
    halt,
    items,
    length,
    muted,
    next,
    playing,
    position,
    prepared,
    preparing,
    previous,
    run,
    runBytes,
    runTotal,
    seekTo,
    setVolume,
    skip,
    state,
    toggle,
    toggleMute,
    totals,
    volume,
  ]);
}
