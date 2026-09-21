import "./TransportBar.css";

/* ═══════════════════════════════════════════════════════════════════════
 * TransportBar — la barra al pie del chasis.
 *
 * En la referencia es el transporte del reproductor: botón redondo, barra
 * de progreso segmentada en verde y un tiempo a la derecha.
 *
 * Aquí esa barra es **el progreso real** del escaneo o de la importación.
 * Podría haberse dejado como decoración al 62 % fijo, que es como está en
 * la página de muestra, pero una barra de progreso que no mide nada es
 * exactamente el tipo de adorno que este proyecto evita. Cuando haya
 * reproductor de vídeo, el mismo hueco servirá para la reproducción.
 *
 * No lleva fondo ni borde: la barra la PINTA `ShellFrame` como `<path>`,
 * porque su canto inferior es el perfil del marco desplazado y escribirlo
 * dos veces garantiza que las dos copias se separen. Esto solo coloca los
 * controles encima.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function TransportBar({
  progress,
  readout,
  onPlay,
  playLabel,
}: {
  /** 0–1, o `null` si no hay nada en curso. */
  progress: number | null;
  readout?: string;
  /** Sin manejador, el botón existe pero está deshabilitado. */
  onPlay?: () => void;
  playLabel: string;
}) {
  const pct = progress === null ? 0 : Math.round(Math.min(1, Math.max(0, progress)) * 100);

  return (
    <>
      {/* El botón redondo. Quinta excepción al `border-radius: 0` que
          CLAUDE.md reconoce: la forma ES el significado del control.
          
          Sobresale por debajo de la barra —`margin-bottom` negativo—
          porque en la referencia se apoya en el tramo GRUESO del marco,
          que ShellFrame dibuja asomando bajo el tramo fino. No es un
          desalineado: es la pieza encajando en el hueco que el chasis le
          deja.
          
          Va deshabilitado mientras no haya reproductor: un botón de play
          que no reproduce nada sería la misma mentira que un menú que no
          abre. */}
      <button
        type="button"
        className="transport-btn"
        title={playLabel}
        aria-label={playLabel}
        disabled={onPlay === undefined}
        onClick={onPlay}
      >
        <i className="transport-glyph" />
      </button>

      <div className="cv-progress cv-in">
        <div className="cv-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      {readout !== undefined && <span className="transport-time">{readout}</span>}
    </>
  );
}
