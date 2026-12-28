import { useMemo } from "react";

import "./SummaryView.css";
import { useLibrary } from "../../store/library";
import { useUi } from "../../store/ui";
import { capturedAt } from "../../store/useReel";
import { formatDay, formatDuration, formatSize, STRINGS } from "../../strings";
import { fadeEdges } from "../../ui/fadeEdges";
import { isoDay } from "../../utils/search";
import { summarise } from "../../utils/summary";

const S = STRINGS.summary;

/** La tarjeta de un vistazo: cuánto hay, de cuándo y de qué cámara. */
export default function SummaryView() {
  const items = useLibrary((s) => s.items);
  const details = useLibrary((s) => s.details);
  const detailed = useLibrary((s) => s.detailed);
  const all = useMemo(() => summarise(items, details, (item) => capturedAt(item, details)), [items, details]);
  const facts: [string, string | number][] = [
    [S.photos, all.photos],
    [S.videos, all.videos],
    [S.size, formatSize(all.bytes)],
    ...(all.playing > 0 ? [[S.playing, formatDuration(all.playing)] as [string, string]] : []),
    ...(all.first !== null && all.latest !== null ? [[S.first, formatDay(all.first)], [S.latest, formatDay(all.latest)]] as [string, string][] : []),
    [S.rated, all.rated],
    [S.imported, all.imported],
  ];

  return (
    <div className="summary" ref={fadeEdges}>
      <h1 className="summary-title">{S.title}</h1>
      <dl className="summary-facts cv-well cv-in">
        {facts.map(([label, value]) => (
          <div key={label} className="summary-fact"><dt className="cv-well-key">{label}</dt><dd className="cv-well-val">{value}</dd></div>
        ))}
      </dl>
      {!detailed && items.length > 0 && <p className="summary-note">{S.reading}</p>}
      <Bars title={S.days} rows={all.days.map(({ time, count }) => ({ name: formatDay(time), count, find: isoDay(time) }))} />
      <Bars title={S.types} rows={all.types.map((type) => ({ ...type, find: `.${type.name}` }))} />
      <Bars title={S.cameras} rows={all.cameras.map((camera) => ({ ...camera, name: camera.name || S.unknownCamera, find: camera.name }))} />
    </div>
  );
}

/** Enseña en la galería solo lo de esa barra. */
function show(find: string): void {
  const { clearFilters, setFilter, setSearch } = useUi.getState();
  clearFilters();
  setSearch(find);
  setFilter("all");
}

function Bars({ title, rows }: { title: string; rows: { name: string; count: number; bytes?: number; find: string }[] }) {
  if (rows.length === 0) return null;
  const top = Math.max(...rows.map(({ count }) => count));
  return (
    <section>
      <h2 className="summary-key">{title}</h2>
      <ul className="summary-bars cv-well cv-in">
        {rows.map(({ name, count, bytes, find }) => (
          <li key={name}><button type="button" className="summary-bar" title={S.show} disabled={find === ""} onClick={() => show(find)}>
            <span className="summary-name">{name}</span>
            <span className="summary-line" style={{ width: `${(count / top) * 100}%` }} />
            <span className="cv-well-val">{count}{bytes !== undefined && ` · ${formatSize(bytes)}`}</span>
          </button></li>
        ))}
      </ul>
    </section>
  );
}
