import type { ReactNode } from "react";
import RailCameraInfo from "./RailCameraInfo";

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
  /** Apagada cuando todavía no puede hacer nada. Se ve, no se pulsa. */
  disabled?: boolean;
}

/* ── Los glifos ───────────────────────────────────────────────────────
 * SVG en línea, sin librería de iconos. `PLAN.md` §4 no lista ninguna y
 * estos cinco no son genéricos: son los del aparato, y un paquete de
 * iconos de 2020 los traería con trazo fino y esquinas redondeadas, que
 * es exactamente el acento equivocado.
 *
 * Dibujados sobre una rejilla de 16, en relleno y no en trazo: a 22du
 * sobre la teja y a 14du en la fila, un trazo de 1,5 se emborrona y un
 * relleno no. Heredan el color, que lo pone el CSS de la pieza.
 *
 * Viven aquí y no en el hook que arma las pestañas porque son
 * presentación, y el hook es un `.ts` sin JSX. Van indexados por id con
 * caída a nada: una pestaña sin glifo sale sin él, no rota.
 *
 * Las tejas estaban colocadas y VACÍAS desde la sesión 4 —`VISUAL.md` §9
 * las tenía pendientes— y cinco cuadrados en blanco en una columna no se
 * leen como iconos sin dibujar: se leen como imágenes que no cargaron. */
const GLYPHS: Record<string, ReactNode> = {
  /* Un cuadrante de cuatro: dice "todo" sin recurrir a un símbolo. */
  all: (
    <>
      <rect x="2" y="2" width="5" height="5" />
      <rect x="9" y="2" width="5" height="5" />
      <rect x="2" y="9" width="5" height="5" />
      <rect x="9" y="9" width="5" height="5" />
    </>
  ),
  /* Marco con horizonte y sol: la foto, no una cámara — la cámara es el
   * origen y estas son las fotos que ya salieron de ella. */
  image: (
    <>
      <path d="M1 3h14v10H1z M2.4 4.4v8.2h11.2V4.4z" fillRule="evenodd" />
      <circle cx="5" cy="7" r="1.3" />
      <path d="M2.4 12.6 6.2 8.4l2.3 2.6 2.1-2 3 3.6z" />
    </>
  ),
  /* Tira de película: el marco y sus dos columnas de perforaciones. */
  video: (
    <>
      <path d="M1 3h14v10H1z M2.4 4.4v8.2h11.2V4.4z" fillRule="evenodd" />
      <rect x="3.4" y="5.2" width="1.6" height="1.6" />
      <rect x="3.4" y="9.2" width="1.6" height="1.6" />
      <rect x="11" y="5.2" width="1.6" height="1.6" />
      <rect x="11" y="9.2" width="1.6" height="1.6" />
      <path d="M6.6 5.6 11 8l-4.4 2.4z" />
    </>
  ),
  /* Engranaje: ocho dientes en corona y el buje hueco. Con menos dientes
   * se lee como una estrella o como un sol. */
  settings: (
    /* Un solo `path` con las dos subfiguras y `evenodd`: así el buje es un
     * AGUJERO y se ve la teja por él. Con un `circle` aparte habría que
     * pintarlo del color del fondo, y el fondo de la teja es un degradado
     * — el tapón se vería a la primera. */
    <path
      fillRule="evenodd"
      d="M8 1.2 9.4 3l2.2-.6.6 2.2 1.8 1.4-1.3 1.9 1.3 1.9-1.8 1.4-.6 2.2-2.2-.6L8 14.8 6.6 13l-2.2.6-.6-2.2-1.8-1.4L3.3 8 2 6.1l1.8-1.4.6-2.2 2.2.6z M8 5.9a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 1 0 0-4.2z"
    />
  ),
  /* Flecha hacia una bandeja: entra, no sale. El sentido es lo único que
   * distingue importar de exportar, así que la punta manda. */
  import: (
    <>
      <rect x="7" y="1.6" width="2" height="6" />
      <path d="M4.4 7 8 11.2 11.6 7z" />
      <path d="M2 11.4h1.8v2.2h8.4v-2.2H14V15H2z" />
    </>
  ),
};

function Glyph({ id }: { id: string }) {
  const glyph = GLYPHS[id];
  if (glyph === undefined) return null;

  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      {glyph}
    </svg>
  );
}

export default function LibraryRail<T extends string>({
  tabs,
  active,
  onSelect,
  inlineIcons = false,
}: {
  tabs: RailTab<T>[];
  /** `null` cuando no hay ninguna: la pantalla de origen no es una pestaña. */
  active: T | null;
  onSelect: (id: T) => void;
  /**
   * Iconos dentro de la fila en vez de en columna sobre el saliente.
   *
   * A tamaño completo **no hay saliente**: el chasis es un rectángulo, y
   * una columna de tejas colocada donde estaría el saliente queda
   * flotando suelta a la izquierda del riel, fuera de todo. Ahí el icono
   * va donde va en cualquier lista: al lado de su texto.
   */
  inlineIcons?: boolean;
}) {
  return (
    <>
      {/* Las tejas van sobre el saliente, y el saliente solo existe a
          tamaño mínimo. Sigue sin haber teja "activa": en la referencia
          las cinco se distinguen por su icono, no por un estado. */}
      {!inlineIcons && (
        <div className="tiles" aria-hidden="true">
          {tabs.map((tab) => (
            <span key={tab.id} className="tile">
              <Glyph id={tab.id} />
            </span>
          ))}
        </div>
      )}

      <nav className={inlineIcons ? "rail has-inline-icons" : "rail"}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`rail-tab${tab.id === active ? " is-active" : ""}${tab.id === "all" ? " rail-section-title" : ""}`}
            aria-current={tab.id === active ? "page" : undefined}
            /* Apagada, no escondida. Que la entrada exista dice qué va a
               poder hacerse; que esté apagada dice que todavía no. Es el
               mismo criterio que ya siguen los menús. */
            disabled={tab.disabled}
            onClick={() => onSelect(tab.id)}
          >
            {inlineIcons && (
              <span className="rail-icon" aria-hidden="true">
                <Glyph id={tab.id} />
              </span>
            )}
            {tab.label}
          </button>
        ))}
        <RailCameraInfo />
      </nav>
    </>
  );
}
