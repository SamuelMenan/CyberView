import { useRef } from "react";
import "./StatusStrip.css";
import { useSlide } from "../../ui/useSlide";

/* ═══════════════════════════════════════════════════════════════════════
 * StatusStrip — la franja de estado, al pie del cuerpo.
 *
 * En la referencia cruza el escenario y el panel de lado a lado, y lleva
 * dos filas: estado y recuento a la izquierda, totales a la derecha. Es
 * un campo negro, así que los valores pueden ser OSD — `--cv-phosphor` no
 * pasa AA sobre el chasis pálido, pero sobre negro sí.
 *
 * Lleva el ÚNICO punto del programa donde AGENTS.md permite emisión: el
 * LED. Un LED es literalmente una luz y florece; un número en una
 * pantalla, no. Los tokens `--cv-glow-*` existían desde la sesión 4 y no
 * los usaba nadie, que es lo que pasa cuando la única pieza que los
 * justifica está sin construir.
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
  const strip = useRef<HTMLDivElement>(null);
  useSlide(strip);
  return (
    <div className="status" ref={strip}>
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
