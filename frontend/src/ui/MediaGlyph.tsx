/** Shared optical size for the appliance keys and the two small stage keys. */
const PATHS = {
  previous: "M4 3v10M12 3 5 8l7 5Z",
  next: "M12 3v10M4 3l7 5-7 5Z",
  stop: "M4 4h8v8H4Z",
  /* Los mismos trazos en los dos: así uno se transforma en el otro. La
   * segunda barra de la pausa es aparte (`.pause-bar`). */
  play: "M5 3L13 8L5 13Z",
  pause: "M5 3L5 8L5 13Z",
  rewind: "M8 3 1 8l7 5ZM15 3 8 8l7 5Z",
  forward: "M1 3l7 5-7 5ZM8 3l7 5-7 5Z",
  speaker: "M2 6h3l4-3v10l-4-3H2ZM11 6a3 3 0 0 1 0 4M13 4a6 6 0 0 1 0 8",
  muted: "M2 6h3l4-3v10l-4-3H2ZM11 6l4 4M15 6l-4 4",
  minus: "M3 8h10",
  plus: "M3 8h10M8 3v10",
  fit: "M6 2H2v4M10 2h4v4M2 10v4h4M14 10v4h-4M5 5h6v6H5Z",
  actual: "M3 5l2-1v8M10 5l2-1v8M8 6v1M8 10v1",
  rotate: "M12 6a5 5 0 1 0 1 5M12 2v4H8",
  thumbnails: "M1 4h4v8H1ZM6 4h4v8H6ZM11 4h4v8h-4Z",
  options: "M2 4h12M2 8h12M2 12h12M5 2v4M11 6v4M6 10v4",
  fullscreen: "M1 6V1h5M15 10v5h-5",
  restore: "M6 1v5H1M10 15v-5h5",
  close: "m4 4 8 8m0-8-8 8",
  collapseSide: "M6 3l5 5-5 5",
  expandSide: "M10 3 5 8l5 5",
} as const;

export type MediaGlyphName = keyof typeof PATHS;

export default function MediaGlyph({ name }: { name: MediaGlyphName }) {
  return <svg className="media-glyph" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" ><path d={PATHS[name]} />{(name === "play" || name === "pause") && <path className="pause-bar" data-off={name === "play" || undefined} d="M11 3v10" />}</g></svg>;
}
