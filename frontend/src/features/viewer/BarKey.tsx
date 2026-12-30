import type { ComponentPropsWithRef } from "react";

import MediaGlyph, { type MediaGlyphName } from "../../ui/MediaGlyph";

/** Una tecla de la cápsula: solo el símbolo, y su fondo al pasar por ella.
 * Lo demás que reciba es para el botón, que un menú puede necesitarlo. */
export default function BarKey({ glyph, label, onPress, pressed, ...rest }: {
  glyph: MediaGlyphName; label: string; onPress?: () => void; pressed?: boolean;
} & ComponentPropsWithRef<"button">) {
  return <button type="button" className="full-bar-key" title={label} aria-label={label} aria-pressed={pressed}
    disabled={onPress === undefined && rest["aria-haspopup"] === undefined} onClick={onPress} {...rest}>
    <MediaGlyph name={glyph} />
  </button>;
}
