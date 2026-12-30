import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import "./LibraryView.css";
import GalleryBar from "./GalleryBar";
import GalleryCell, { type Reach } from "./GalleryCell";
import ScrollDay from "./ScrollDay";
import SourceArt from "../shared/SourceArt";
import { leaveFrom, useGalleryMotion, useMarkGlide } from "./useGalleryMotion";
import { useGalleryKeys } from "./useGalleryKeys";
import { useGaze } from "./useGaze";
import { useWheelSize } from "./useWheelSize";
import { useVirtualGrid } from "./useVirtualGrid";
import { capturedAt, useReel } from "../../store/useReel";
import { dragFiles } from "../../services/drop";
import { originalUrl } from "../../services/media";
import { copyUrl, previewUrl, wholeThumbUrl } from "../../services/thumbs";
import { useLibrary } from "../../store/library";
import { useNotice } from "../../store/notice";
import { targets } from "../../store/targets";
import { useSelection } from "../../store/selection";
import { useSettings } from "../../store/settings";
import { useUi } from "../../store/ui";
import { fadeRunway } from "../../ui/fadeEdges";
import type { MediaItem } from "../../types/media";
import { formatDay, formatDuration, formatSize, STRINGS } from "../../strings";
import { rowAt, sectionsOf } from "../../utils/gridRows";

const durationOf = (seconds: number | null | undefined) => (seconds ? formatDuration(seconds) : undefined);

export default function LibraryView() {
  const root = useLibrary((s) => s.root);
  const query = useUi((s) => s.search);
  const filter = useUi((s) => s.filter);
  const step = useSettings((s) => s.thumbStep);
  const grouped = useSettings((s) => s.groupByDay && s.sortBy === "date");
  const order = useSettings((s) => `${s.sortBy}${s.sortReversed}${s.groupByDay}`);
  const details = useLibrary((s) => s.details);
  const detailed = useLibrary((s) => s.detailed);
  const total = useLibrary((s) => s.items.length);
  const minRating = useUi((s) => s.minRating);
  const onlyNew = useUi((s) => s.onlyNew);

  const { items } = useReel();
  const selectedId = useSelection((s) => s.selectedId);
  const chosen = useSelection((s) => s.chosen);
  const select = useSelection((s) => s.select);
  const setView = useUi((s) => s.setView);

  const contextKey = JSON.stringify([root, query, filter, step, order, minRating, onlyNew]);
  const byDate = useSettings((s) => s.sortBy === "date");
  const dayOf = useCallback((item: MediaItem) => {
    const { detailed, details } = useLibrary.getState();
    const time = capturedAt(item, detailed ? details : null);
    return time === null ? STRINGS.gallery.unknownDay : formatDay(time);
  }, []);
  const sections = useMemo(() => (grouped ? sectionsOf(items, dayOf) : null),
  /* Las tandas de datos no mueven los días: solo la última. */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [grouped, items, detailed]);
  const saved = useRef(useUi.getState().libraryScroll);
  const restored = useRef(false);
  const { element, scrollRef, rows, columns, gap, cellWidth, width, pixels, virtualizer } = useVirtualGrid(items.length, step,
    saved.current?.key === contextKey ? saved.current.offset : 0, sections);
  useEffect(() => {
    if (restored.current || !virtualizer.scrollElement || width <= 0) return;
    const previous = saved.current;
    if (previous?.key === contextKey) {
      if (previous.selectedId === selectedId && previous.columns === columns) virtualizer.scrollToOffset(previous.offset);
      else {
        const index = items.findIndex(item => item.id === selectedId);
        if (index >= 0) virtualizer.scrollToIndex(rowAt(rows, index), { align: "center" });
      }
    }
    restored.current = true;
    if (previous?.key === contextKey) {
      const frame = requestAnimationFrame(() => {
        /* Quien viene escribiendo en el buscador sigue escribiendo. */
        if (document.activeElement instanceof HTMLInputElement) return;
        virtualizer.scrollElement?.querySelector<HTMLElement>('.cell[aria-pressed="true"]')?.focus({ preventScroll: true });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [virtualizer, columns, rows, width, contextKey, items, selectedId]);

  const mounted = virtualizer.getVirtualItems();
  useGaze(items, rows, virtualizer.range, mounted.length === 0 ? null
    : { startIndex: mounted[0].index, endIndex: mounted[mounted.length - 1].index }, pixels);

  const dayAt = useCallback((offset: number) => {
    const line = rows[virtualizer.getVirtualItemForOffset(offset)?.index ?? 0];
    if (!byDate || !line) return null;
    return line.kind === "title" ? line.section.title : dayOf(items[line.start]);
  }, [byDate, dayOf, items, rows, virtualizer]);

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
    virtualizer.scrollToIndex(rowAt(rows, index), { align: "auto" });
    const id = items[index].id;
    /* Lejos, la celda tarda un fotograma en existir. */
    let tries = 0;
    const focus = () => {
      const cell = gallery.current?.querySelector<HTMLElement>(`.cell[data-id="${CSS.escape(id)}"]`);
      if (cell) cell.focus({ preventScroll: true });
      else if ((tries += 1) < 10) requestAnimationFrame(focus);
    };
    focus();
  }, [virtualizer, rows, items]);

  const choose = useCallback((id: string, reach: Reach) => {
    const { anchorId, toggle, extend } = useSelection.getState();
    if (reach === "add") return toggle(id);
    const from = reach === "range" ? items.findIndex((item) => item.id === anchorId) : -1;
    if (from === -1) return select(id);
    const to = items.findIndex((item) => item.id === id);
    extend(items.slice(Math.min(from, to), Math.max(from, to) + 1).map((item) => item.id), id);
  }, [items, select]);
  const onWheel = useWheelSize();
  /* Si es una de las elegidas van todas; si no, solo ella. */
  const carry = useCallback((id: string) => {
    if (!useSelection.getState().chosen.has(id)) select(id);
    void dragFiles(targets().map(({ path }) => path)).catch(useNotice.getState().report);
  }, [select]);
  const page = useCallback(() => {
    const { startIndex, endIndex } = virtualizer.range ?? { startIndex: 0, endIndex: 0 };
    return Math.max(1, endIndex - startIndex - 1);
  }, [virtualizer]);
  useGalleryKeys({ items, rows, page, choose, reveal, open });
  /* Con varios elegidos no hay una marca que viaje. */
  useMarkGlide(gallery, chosen.size > 0 ? null : selectedId);

  if (items.length === 0) {

    const empty =
      root === null
        ? { title: STRINGS.library.noSource, hint: STRINGS.library.noSourceHint,
            action: { label: STRINGS.library.chooseSource, run: () => setView("home") } }
        : total === 0 || (query.trim() === "" && minRating === 0 && !onlyNew)
          ? { title: STRINGS.scan.empty, hint: STRINGS.library.emptyHint, action: null }
          : query.trim() !== "" ? { title: STRINGS.toolbar.noMatches, hint: STRINGS.library.noMatchHint,
              action: { label: STRINGS.library.clearSearch, run: () => useUi.getState().setSearch("") } }
          : { title: STRINGS.gallery.noFilterMatch, hint: STRINGS.gallery.noFilterMatchHint,
              action: { label: STRINGS.gallery.showAll, run: useUi.getState().clearFilters } };

    return (
      <div className="library is-empty" ref={gallery}>
        <GalleryBar shown={0} total={total} />
        <div className="cv-empty">
          {root === null && <SourceArt />}
          <p className="cv-empty-title">{empty.title}</p>
          <p className="cv-empty-sub">{empty.hint}</p>
          {empty.action && <button type="button" className="cv-btn" onClick={empty.action.run}>{empty.action.label}</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="library cv-edges" ref={gallery} onWheel={onWheel}>
        <GalleryBar shown={items.length} total={total} />
        <div className="library-scroll" ref={scrollRef}>

          <div className="library-runway" ref={fadeRunway} style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((row) => {
            const line = rows[row.index];
            if (line.kind === "title") {
              const { title, start, count } = line.section;
              return (
                <div key={row.key} className="library-row" data-index={row.index} ref={virtualizer.measureElement}
                  style={{ transform: `translateY(${row.start}px)` }}>
                  <button type="button" className="library-day" title={STRINGS.gallery.selectDay}
                    onClick={() => useSelection.getState().choose(items.slice(start, start + count).map(({ id }) => id))}>
                    {title}<span className="library-day-count">{count}</span>
                  </button>
                </div>
              );
            }
            const rowItems = items.slice(line.start, line.end);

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

                    chosen={chosen.has(item.id)}
                    rating={item.rating}
                    imported={item.imported}
                    turns={item.turns}
                    duration={durationOf(details.get(item.id)?.duration)}
                    onSelect={choose}
                    onOpen={open}
                    onCarry={carry}

                    src={wholeThumbUrl(item.path, pixels)}

                    preview={item.kind === "image" ? previewUrl(item.path, pixels) : undefined}
                    copy={item.kind === "image" ? copyUrl(item.path, pixels) : undefined}
                    poster={item.kind === "video" ? originalUrl(item.path) : undefined}
                  />
                ))}
              </div>
            );
          })}
          </div>
        </div>
        <ScrollDay scroll={element} dayAt={dayAt} />
    </div>
  );
}
