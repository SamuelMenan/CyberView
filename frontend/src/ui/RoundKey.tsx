import "./TransportKeys.css";
import MediaGlyph, { type MediaGlyphName } from "./MediaGlyph";

/** Una tecla redonda de aparato. Sin `onPress` sale apagada: un botón que
 * no manda nada es la misma mentira que un menú que no abre. */
export default function RoundKey({ glyph, label, onPress, big = false, pressed, className = "" }: {
  glyph: MediaGlyphName;
  label: string;
  onPress?: () => void;
  /** El pomo grande. */
  big?: boolean;
  pressed?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`${big ? "transport-btn" : "transport-key"} ${className}`.trim()}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={onPress === undefined}
      onClick={onPress}
    >
      <MediaGlyph name={glyph} />
    </button>
  );
}
