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
  const minRating = useUi((s) => s.minRating);
  const onlyNew = useUi((s) => s.onlyNew);
  const several = useSelection((s) => s.chosen.size > 0);
  /* La ventana pequeña no tiene caja de búsqueda: sin esto, nada diría
   * por qué faltan archivos. */
  const search = useUi((s) => s.search.trim());
  const small = useWindow((s) => s.mode === "min");
  const searching = small && search !== "";
  if (several) return <Chosen />;
  if (minRating === 0 && !onlyNew && !searching) return null;
  return (
    <div className="gallery-bar">
      {searching && <span className="gallery-bar-key">{search}</span>}
      {minRating > 0 && <Stars value={minRating} />}
      {onlyNew && <span className="gallery-bar-key">{S.onlyNew}</span>}
      <span className="gallery-bar-text">{S.showing} {shown} {S.of} {total}</span>
      <button type="button" className="cv-btn cv-out" onClick={useUi.getState().clearFilters}>{S.showAll}</button>
    </div>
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
