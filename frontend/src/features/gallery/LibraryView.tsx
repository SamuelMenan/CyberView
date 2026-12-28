import { useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import "./LibraryView.css";
import GalleryCell from "./GalleryCell";
import SourceArt from "../shared/SourceArt";
import { leaveFrom, useGalleryMotion, useMarkGlide } from "./useGalleryMotion";
import { useGalleryKeys } from "./useGalleryKeys";
import { useVirtualGrid } from "./useVirtualGrid";
import { useReel } from "../../store/useReel";
import { originalUrl } from "../../services/media";
import { previewUrl, wholeThumbUrl } from "../../services/thumbs";
import { useLibrary } from "../../store/library";
import { useSelection } from "../../store/selection";
import { useSettings } from "../../store/settings";
import { useUi } from "../../store/ui";
import { fadeRunway } from "../../ui/fadeEdges";
import { formatSize, STRINGS } from "../../strings";


export default function LibraryView() {
  const root = useLibrary((s) => s.root);
  const query = useUi((s) => s.search);
  const filter = useUi((s) => s.filter);
  const step = useSettings((s) => s.thumbStep);

  const { items } = useReel();
  const selectedId = useSelection((s) => s.selectedId);
  const select = useSelection((s) => s.select);
  const setView = useUi((s) => s.setView);

  const contextKey = JSON.stringify([root, query, filter, step]);
  const saved = useRef(useUi.getState().libraryScroll);
  const restored = useRef(false);
  const { scrollRef, columns, gap, cellWidth, width, pixels, virtualizer } = useVirtualGrid(items.length, step,
    saved.current?.key === contextKey ? saved.current.offset : 0);
  useEffect(() => {
    if (restored.current || !virtualizer.scrollElement || width <= 0) return;
    const previous = saved.current;
    if (previous?.key === contextKey) {
      if (previous.selectedId === selectedId && previous.columns === columns) virtualizer.scrollToOffset(previous.offset);
      else {
        const index = items.findIndex(item => item.id === selectedId);
        if (index >= 0) virtualizer.scrollToIndex(Math.floor(index / columns), { align: "center" });
      }
    }
    restored.current = true;
    if (previous?.key === contextKey) {
      const frame = requestAnimationFrame(() => virtualizer.scrollElement?.querySelector<HTMLElement>('.cell[aria-pressed="true"]')?.focus({ preventScroll: true }));
      return () => cancelAnimationFrame(frame);
    }
  }, [virtualizer, columns, width, contextKey, items, selectedId]);

  const gallery = useRef<HTMLDivElement>(null);
  useGalleryMotion(gallery, JSON.stringify([root, filter]), virtualizer.getVirtualItems().length > 0);

  const open = useCallback(
    (id: string) => {
      leaveFrom(gallery.current, id);
      useUi.setState({ libraryScroll: { key: contextKey, offset: virtualizer.scrollOffset ?? 0, selectedId: id, columns } });
      select(id);
      setView("viewer");
    },
    [select, setView, contextKey, virtualizer, columns],
  );

  /* Al irse a otra sección se apunta por dónde iba. */
  const place = useRef(() => {});
  place.current = () => useUi.setState({ libraryScroll: {
    key: contextKey, offset: virtualizer.scrollOffset ?? 0, selectedId: useSelection.getState().selectedId, columns,
  } });
  useLayoutEffect(() => () => place.current(), []);

  const reveal = useCallback((index: number) => {
    virtualizer.scrollToIndex(Math.floor(index / columns), { align: "auto" });
    const id = items[index].id;
    /* Lejos, la celda tarda un fotograma en existir. */
    let tries = 0;
    const focus = () => {
      const cell = gallery.current?.querySelector<HTMLElement>(`.cell[data-id="${CSS.escape(id)}"]`);
      if (cell) cell.focus({ preventScroll: true });
      else if ((tries += 1) < 10) requestAnimationFrame(focus);
    };
    focus();
  }, [virtualizer, columns, items]);
  useGalleryKeys({ items, columns, reveal, open });
  useMarkGlide(gallery, selectedId);

  if (items.length === 0) {

    const empty =
      root === null
        ? { title: STRINGS.library.noSource, hint: STRINGS.library.noSourceHint,
            action: { label: STRINGS.library.chooseSource, run: () => setView("home") } }
        : query.trim() === ""
          ? { title: STRINGS.scan.empty, hint: STRINGS.library.emptyHint, action: null }
          : { title: STRINGS.toolbar.noMatches, hint: STRINGS.library.noMatchHint,
              action: { label: STRINGS.library.clearSearch, run: () => useUi.getState().setSearch("") } };

    return (
      <div className="library is-empty" ref={gallery}>
        <div className="cv-empty">
          {root === null && <SourceArt />}
          <p className="cv-empty-title">{empty.title}</p>
          <p className="cv-empty-sub">{empty.hint}</p>
          {empty.action && <button type="button" className="cv-btn cv-out" onClick={empty.action.run}>{empty.action.label}</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="library cv-edges" ref={gallery}>
        <div className="library-scroll" ref={scrollRef}>

          <div className="library-runway" ref={fadeRunway} style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((row) => {
            const start = row.index * columns;
            const rowItems = items.slice(start, start + columns);

            return (
              <div
                key={row.key}
                className="library-row"
                data-index={row.index}
                ref={virtualizer.measureElement}
                style={{ transform: `translateY(${row.start}px)`, gap, "--gallery-cell-width": `${cellWidth}px` } as CSSProperties}
              >
                {rowItems.map((item) => (
                  <GalleryCell
                    key={item.id}
                    name={item.fileName}
                    meta={formatSize(item.size)}
                    kind={item.kind === "video" ? "video" : "photo"}
                    state={item.id === selectedId ? "selected" : "idle"}
                    id={item.id}

                    onSelect={select}
                    onOpen={open}

                    src={wholeThumbUrl(item.path, pixels)}

                    preview={item.kind === "image" ? previewUrl(item.path, pixels) : undefined}
                    poster={item.kind === "video" ? originalUrl(item.path) : undefined}
                  />
                ))}
              </div>
            );
          })}
          </div>
        </div>

    </div>
  );
}
