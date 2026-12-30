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

  return (
    <svg className="histogram" viewBox="0 0 64 100" preserveAspectRatio="none" role="img" aria-label={STRINGS.meta.histogram}>
      <defs>
        <linearGradient id="histogram-light" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity="0.8" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.08" />
        </linearGradient>
      </defs>
      {found?.path === path && <path key={path} d={areaOf(found.levels.light)} fill="url(#histogram-light)" />}
    </svg>
  );
}

const areaOf = (levels: number[]) =>
  `M0 100${levels.map((level, at) => `L${at} ${(100 - level * 96).toFixed(1)}L${at + 1} ${(100 - level * 96).toFixed(1)}`).join("")}L64 100Z`;
