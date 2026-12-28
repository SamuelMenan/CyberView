import "./StageHeader.css";

/* ═══════════════════════════════════════════════════════════════════════
 * StageHeader — la ruta, flotando sobre el escenario.
 *
 * En la referencia `E:\ SONY_CARD` está **sobre el campo negro**, no en
 * una cabecera aparte con su propio fondo. Es un solo campo continuo y el
 * texto flota encima; meterlo en una barra propia partiría el escenario
 * en dos y le quitaría al negro lo que lo hace un pozo.
 *
 * Presentación pura: recibe la ruta ya escrita.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function StageHeader({ path }: { path: string }) {
  return (
    <div className="stage-head cv-selectable" title={path}>
      {path}
    </div>
  );
}
