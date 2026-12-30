import { FLUENT } from "./fluent";

export type MediaGlyphName = keyof typeof FLUENT;

/** Un símbolo de botón. Hereda el color de donde se monte. */
export default function MediaGlyph({ name }: { name: MediaGlyphName }) {
  const [grid, path] = FLUENT[name];
  /* Con `key`: al pasar de play a pausa entra el nuevo con su gesto. */
  return (
    <svg key={name} className="media-glyph" data-swap={name === "play" || name === "pause" || undefined}
      viewBox={`0 0 ${grid} ${grid}`} fill="currentColor" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}
