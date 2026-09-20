import "./LibraryRail.css";

/* ═══════════════════════════════════════════════════════════════════════
 * LibraryRail — el riel y la columna de tejas del saliente.
 *
 * Es la pieza que define la silueta: el saliente sobresale 26du por la
 * izquierda del cuerpo, y la columna de tejas vive sobre él. En la
 * referencia (WMP9, modo completo) es la lista vertical de la izquierda.
 *
 * Teja y pestaña comparten paso (`--cv-tab-pitch`), así que la teja i y
 * la pestaña i se leen como una sola fila. El hueco entre tejas es lo que
 * sobra del paso, calculado y no elegido: así no pueden desalinearse.
 *
 * Presentación pura: recibe las pestañas y avisa de cuál se eligió.
 * ═══════════════════════════════════════════════════════════════════════ */

export interface RailTab<T extends string> {
  id: T;
  label: string;
}

export default function LibraryRail<T extends string>({
  tabs,
  active,
  onSelect,
}: {
  tabs: RailTab<T>[];
  active: T;
  onSelect: (id: T) => void;
}) {
  return (
    <>
      {/* Las tejas van sobre el saliente, fuera del cuerpo. Todavía sin
          glifos: `VISUAL.md` §9 los tiene pendientes, y marcar una activa
          mientras están vacías las convierte en casillas de verificación. */}
      <div className="tiles" aria-hidden="true">
        {tabs.map((tab) => (
          <span key={tab.id} className="tile" />
        ))}
      </div>

      <nav className="rail">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={tab.id === active ? "rail-tab is-active" : "rail-tab"}
            aria-current={tab.id === active ? "page" : undefined}
            onClick={() => onSelect(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>
    </>
  );
}
