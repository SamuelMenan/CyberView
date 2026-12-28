import { useEffect, useState } from "react";

import "./Histogram.css";
import { readHistogram } from "../../services/files";
import { withRevision } from "../../services/revision";
import { STRINGS } from "../../strings";
import type { Histogram as Levels } from "../../types/metadata";
import { Recent } from "../../utils/recent";

const known = new Recent<Levels>(60);
/** Pasando fotos deprisa no se lee ninguna de las que no se miran. */
const DELAY_MS = 350;
const CHANNELS = ["light", "red", "green", "blue"] as const;

/** La curva de una cámara: de la sombra, a la izquierda, a la luz. */
export default function Histogram({ path }: { path: string }) {
  const [found, setFound] = useState<{ path: string; levels: Levels } | null>(null);
  useEffect(() => {
    let live = true;
    const show = (levels: Levels) => { if (live) setFound({ path, levels }); };
    /* Con el escaneo: otra tarjeta puede traer otra foto en la misma ruta. */
    const key = withRevision(path);
    const cached = known.get(key);
    if (cached) { show(cached); return; }
    const timer = setTimeout(() => {
      readHistogram(path).then((levels) => { known.set(key, levels); show(levels); }, () => {});
    }, DELAY_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [path]);

  if (found?.path !== path) return null;
  return (
    <section>
      <h3 className="photo-detail-title">{STRINGS.meta.histogram}</h3>
      <svg className="histogram cv-in" viewBox="0 0 64 100" preserveAspectRatio="none" role="img" aria-label={STRINGS.meta.histogram}>
        {CHANNELS.map((channel) => <path key={channel} className="histogram-curve" data-channel={channel} d={areaOf(found.levels[channel])} />)}
      </svg>
    </section>
  );
}

const areaOf = (levels: number[]) =>
  `M0 100${levels.map((level, at) => `L${at} ${(100 - level * 96).toFixed(1)}L${at + 1} ${(100 - level * 96).toFixed(1)}`).join("")}L64 100Z`;
