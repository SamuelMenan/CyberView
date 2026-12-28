import "./GalleryBar.css";
import { useSelection } from "../../store/selection";
import { useTargets } from "../../store/targets";
import { useUi } from "../../store/ui";
import { useWindow } from "../../store/window";
import { formatSize, STRINGS } from "../../strings";
import { Stars } from "../../ui/Stars";

const S = STRINGS.gallery;

/** Qué se está enseñando y qué hay elegido. Sin filtro ni varios elegidos
 * no hay nada que contar, y la franja no está. */
export default function GalleryBar({ shown, total }: { shown: number; total: number }) {
  const finding = useFinding();
  const minRating = useUi((s) => s.minRating);
  const onlyNew = useUi((s) => s.onlyNew);
  const several = useSelection((s) => s.chosen.size > 0);
  if (several && !finding) return <Chosen />;
  /* Con todo filtrado, lo dice la pantalla vacía. */
  if (!finding && (shown === 0 || (minRating === 0 && !onlyNew))) return null;
  return (
    <div className="gallery-bar" data-alone={shown === 0 || undefined}>
      {finding && <Search />}
      {minRating > 0 && <Stars value={minRating} />}
      {onlyNew && <span className="gallery-bar-key">{S.onlyNew}</span>}
      <span className="gallery-bar-text">{S.showing} {shown} {S.of} {total}</span>
      <button type="button" className="cv-btn cv-out" onClick={useUi.getState().clearFilters}>{S.showAll}</button>
    </div>
  );
}

/** La ventana pequeña no tiene la caja de arriba: la suya sale aquí. */
const useFinding = () => {
  const small = useWindow((s) => s.mode === "min");
  return useUi((s) => small && (s.finding || s.search.trim() !== ""));
};

function Search() {
  const search = useUi((s) => s.search);
  const { finding, setSearch, setFinding } = useUi.getState();
  return (
    <input type="search" className="cv-field cv-in gallery-bar-search" placeholder={STRINGS.toolbar.search}
      aria-label={STRINGS.toolbar.search} value={search} autoFocus={finding}
      onChange={(event) => setSearch(event.target.value)}
      onBlur={() => { if (useUi.getState().search.trim() === "") setFinding(false); }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        setSearch("");
        setFinding(false);
      }} />
  );
}

function Chosen() {
  const files = useTargets();
  const { select, selectedId } = useSelection.getState();
  return (
    <div className="gallery-bar">
      <span className="gallery-bar-key">{files.length} {S.selected}</span>
      <span className="gallery-bar-text">{formatSize(files.reduce((sum, { size }) => sum + size, 0))}</span>
      <button type="button" className="cv-btn cv-out" onClick={useUi.getState().importOnlyChosen}>{S.importSelected}</button>
      <button type="button" className="cv-btn cv-out" onClick={() => select(selectedId)}>{S.clearSelection}</button>
    </div>
  );
}
