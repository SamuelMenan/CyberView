import "./RailGlyph.css";
import MediaGlyph, { type MediaGlyphName } from "../../ui/MediaGlyph";

/* El icono de cada sección, de la misma biblioteca y del mismo color que
 * los botones. */
const ICONS: Record<string, MediaGlyphName> = {
  all: "grid",
  image: "image",
  video: "video",
  import: "download",
  settings: "settings",
};

export default function RailGlyph({ id, on }: { id: string; on: boolean }) {
  const name = ICONS[id];
  return name === undefined ? null : <span className="rail-glyph" data-on={on ? id : undefined}><MediaGlyph name={name} /></span>;
}
