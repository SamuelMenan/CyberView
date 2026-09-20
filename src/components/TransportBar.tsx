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
}: {
  /** 0–1, o `null` si no hay nada en curso. */
  progress: number | null;
  readout?: string;
}) {
  const pct = progress === null ? 0 : Math.round(Math.min(1, Math.max(0, progress)) * 100);

  return (
    <>
      <div className="transport-bar cv-in">
        <div className="transport-fill" style={{ width: `${pct}%` }} />
      </div>
      {readout !== undefined && <span className="transport-time">{readout}</span>}
    </>
  );
}
