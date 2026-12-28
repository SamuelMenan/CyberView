/* Qué está haciendo el aparato AHORA, para la franja de estado y para la
 * barra de progreso.
 *
 * Manda lo más inmediato: preparar un vídeo, reproducirlo, copiar,
 * escanear. Un vídeo sonando mientras el pie anuncia SCAN COMPLETE sería
 * hablar de otra cosa. */

import { useMemo } from "react";

import { useImportRun } from "../store/importRun";
import { useLibrary } from "../store/library";
import { usePlayable } from "../store/playable";
import { usePlayback } from "../store/playback";
import { formatDuration, formatSize, STRINGS } from "../strings";
import type { MediaItem } from "../types/media";

export interface Readout {
  status: string;
  counts?: string;
  totalLabel?: string;
  totalValue?: string;
  running: boolean;
  /** 0–1, o `null` si no hay nada en curso. */
  progress: number | null;
}

const SCAN_LABEL = {
  scanning: STRINGS.scan.scanning,
  cancelled: STRINGS.scan.cancelled,
  complete: STRINGS.scan.complete,
} as const;

export function useReadout(): Readout {
  const preparing = usePlayable((s) => s.status === "preparing");
  const prepared = usePlayable((s) => s.fraction);
  const video = useVideoReadout();
  const copy = useImportReadout();
  const scan = useScanReadout();

  if (preparing) {
    return {
      status: STRINGS.foot.preparing,
      counts: `${Math.round(prepared * 100)}%`,
      running: true,
      progress: prepared,
    };
  }
  return video ?? copy ?? scan;
}

/* Sin recuentos ni totales: son de la tarjeta, y aquí el pie habla de
 * este vídeo. */
function useVideoReadout(): Readout | null {
  const active = usePlayback((s) => s.active);
  const playing = usePlayback((s) => s.playing);
  const position = usePlayback((s) => s.position);
  const duration = usePlayback((s) => s.duration);
  if (!active) return null;
  return {
    status: playing ? STRINGS.foot.playing : STRINGS.foot.paused,
    counts: `${formatDuration(position)} / ${formatDuration(duration)}`,
    running: playing,
    progress: duration === 0 ? 0 : position / duration,
  };
}

/* La importación sí conoce su total desde el primer archivo. */
function useImportReadout(): Readout | null {
  const running = useImportRun((s) => s.status === "running");
  const done = useImportRun((s) => s.done);
  const total = useImportRun((s) => s.total);
  const bytes = useImportRun((s) => s.bytes);
  const fraction = useImportRun((s) => s.fraction);
  if (!running) return null;
  return {
    status: STRINGS.import.copying,
    counts: `${done} / ${total}`,
    totalLabel: STRINGS.foot.total,
    totalValue: formatSize(bytes),
    running: true,
    progress: fraction,
  };
}

const countOf = (items: MediaItem[], kind: MediaItem["kind"]) =>
  items.reduce((sum, item) => sum + (item.kind === kind ? 1 : 0), 0);

function useScanReadout(): Readout {
  const state = useLibrary((s) => s.status);
  const items = useLibrary((s) => s.items);
  const totals = useLibrary((s) => s.totals);

  return useMemo(() => {
    if (state === "idle") return { status: STRINGS.foot.idle, running: false, progress: null };

    const running = state === "scanning";
    const label = SCAN_LABEL[state] ?? STRINGS.scan.complete;
    return {
      /* Un escaneo que se saltó carpetas y no lo dice miente por omisión.
       * Mientras escanea el número aún sube, y no informa de nada. */
      status: !running && totals.skipped > 0
        ? `${label} — ${totals.skipped} ${STRINGS.scan.skipped}`
        : label,
      counts: `${countOf(items, "image")} ${STRINGS.foot.photos} • ${countOf(items, "video")} ${STRINGS.foot.videos}`,
      totalLabel: `${STRINGS.foot.total}: ${totals.files}`,
      totalValue: formatSize(totals.bytes),
      running,
      /* Escaneando no se sabe el total: la barra llena dice «trabajando»
       * sin mentir sobre cuánto falta. */
      progress: running ? 1 : null,
    };
  }, [items, state, totals]);
}
