import "./StatusStrip.css";

/* ═══════════════════════════════════════════════════════════════════════
 * StatusStrip — la franja de estado, al pie del cuerpo.
 *
 * En la referencia cruza el escenario y el panel de lado a lado, y lleva
 * dos filas: estado y recuento a la izquierda, totales a la derecha. Es
 * un campo negro, así que los valores pueden ser OSD — `--cv-phosphor` no
 * pasa AA sobre el chasis pálido, pero sobre negro sí.
 *
 * Presentación pura: recibe cadenas ya formateadas.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function StatusStrip({
  status,
  counts,
  totalLabel,
  totalValue,
  lit = false,
}: {
  status: string;
  counts?: string;
  totalLabel?: string;
  totalValue?: string;
  /** En curso: ámbar en vez de blanco, según el reparto de señal. */
  lit?: boolean;
}) {
  return (
    <div className="status">
      <div className="status-row">
        <span className={lit ? "status-key is-running" : "status-key"}>{status}</span>
        {totalLabel !== undefined && <span className="status-val">{totalLabel}</span>}
      </div>
      <div className="status-row">
        {counts !== undefined && <span className="status-count">{counts}</span>}
        {totalValue !== undefined && <span className="status-val">{totalValue}</span>}
      </div>
    </div>
  );
}
