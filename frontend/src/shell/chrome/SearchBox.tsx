/* El buscador, donde WMP ponía su `Now Playing ▾`: junto a los botones de
 * la ventana en la pequeña y sobre el hombro en la grande. Es el mismo en
 * los dos tamaños, y Ctrl+F lleva a él. */

import "./SearchBox.css";
import { useReel } from "../../store/useReel";
import { useUi } from "../../store/ui";
import { STRINGS } from "../../strings";
import MediaGlyph from "../../ui/MediaGlyph";

const S = STRINGS.toolbar;

export default function SearchBox({ hasMedia }: {
  /** Sin archivos no hay nada que buscar: se ve, apagado. */
  hasMedia: boolean;
}) {
  const search = useUi((s) => s.search);
  const { setSearch, setView } = useUi.getState();
  const nothing = useReel().items.length === 0 && hasMedia && search.trim() !== "";
  return (
    <label className="search cv-glass" title={S.search} data-off={!hasMedia || undefined} data-nothing={nothing || undefined}>
      <MediaGlyph name="search" />
      <input type="search" className="search-field" placeholder={S.search} aria-label={S.search}
        value={search} disabled={!hasMedia}
        onChange={({ target }) => {
          setSearch(target.value);
          /* Los resultados salen en la galería: se va a ella. */
          if (useUi.getState().view !== "library") setView("library");
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" && event.key !== "Enter") return;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "Escape") setSearch("");
          event.currentTarget.blur();
        }} />
      {search !== "" && (
        <button type="button" className="search-clear" title={STRINGS.library.clearSearch} aria-label={STRINGS.library.clearSearch}
          onClick={() => setSearch("")}><MediaGlyph name="close" /></button>
      )}
    </label>
  );
}
