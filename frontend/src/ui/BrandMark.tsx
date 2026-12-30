import "./BrandMark.css";

/** El símbolo de CyberView, sin el nombre: recortado de `icon.png`, cuyo
 * rótulo es casi negro y sobre la carcasa no se lee. */
export default function BrandMark({ label }: { label?: string }) {
  return (
    <svg className="brand-mark" viewBox="98 36 196 132" role={label ? "img" : undefined}
      aria-label={label} aria-hidden={label ? undefined : true}>
      <image href="/icon.png" width="387" height="258" />
    </svg>
  );
}
