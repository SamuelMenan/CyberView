import { useEffect, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { canMove } from "../../utils/motion";
import { useSlide } from "../../ui/useSlide";
import { wholeThumbUrl } from "../../services/thumbs";
import { useSelection } from "../../store/selection";
import { STRINGS } from "../../strings";
import type { MediaItem } from "../../types/media";

/** Only visible neighbours request thumbnails, even on a card with thousands of files. */
export default function ViewerFilmstrip({ items, index, onNavigate }: { items: MediaItem[]; index: number; onNavigate: () => void }) {
  const scroll = useRef<HTMLDivElement>(null);
  const select = useSelection(s => s.select);
  const virtualizer = useVirtualizer({ horizontal: true, count: items.length,
    getScrollElement: () => scroll.current, estimateSize: () => 88, overscan: 3 });
  useSlide(scroll);
  /* Se centra sola. La primera vez aparece ya centrada. */
  const placed = useRef(false);
  useEffect(() => {
    virtualizer.scrollToIndex(index, { align: "center", behavior: placed.current && canMove() ? "smooth" : "auto" });
    placed.current = true;
  }, [index, virtualizer]);
  return <div className="viewer-filmstrip viewer-chrome" ref={scroll} role="group" aria-label={STRINGS.viewer.thumbnails}>
    <div className="viewer-filmstrip-runway" style={{ width: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map(cell => {
        const item = items[cell.index];
        return <button key={item.id} className={`viewer-thumb ${cell.index === index ? "cv-in is-selected" : "cv-out"}`}
          data-turns={item.turns || undefined} aria-label={item.fileName} aria-current={cell.index === index ? "true" : undefined} title={item.fileName}
          style={{ left: cell.start, width: cell.size - 4 }} onClick={() => { onNavigate(); select(item.id); }}
          onKeyDown={event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault(); event.stopPropagation();
            const next = (cell.index + (event.key === "ArrowLeft" ? -1 : 1) + items.length) % items.length;
            onNavigate(); select(items[next].id);
            requestAnimationFrame(() => scroll.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus({ preventScroll: true }));
          }}>
          <img src={wholeThumbUrl(item.path, 160)} alt="" draggable={false} />
          <span>{cell.index + 1}</span>
        </button>;
      })}
    </div>
  </div>;
}
