import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

import "./LibraryView.css";

import GalleryCell from "../components/GalleryCell";
import MetaPanel from "../components/MetaPanel";
import { useMetadata } from "../hooks/useMetadata";
import { pixelsFor, thumbUrl } from "../services/thumbs";
import { useLibrary } from "../store/library";
import { useSelection } from "../store/selection";
import { useUi } from "../store/ui";
import { formatSize, STRINGS } from "../strings";
import { du } from "../utils/metrics";
import type { MediaItem } from "../types/media";

/* La cuadrícula, virtualizada.
 *
 * Una tarjeta de 4.000 fotos son 4.000 celdas con su `<img>`, y el
 * WebView no lo aguanta: `PLAN.md` §4 mete `@tanstack/react-virtual` por
 * esto. Se pintan las filas visibles y unas pocas de margen.
 *
 * Se virtualiza por FILAS, no por celdas. Una cuadrícula uniforme tiene
 * el mismo número de columnas en todas las filas, así que la posición de
 * cualquier celda sale de una división: el virtualizador no necesita
 * conocer 4.000 elementos, le bastan 250 filas.
 *
 * `GalleryCell` se diseñó para esto desde la sesión 4 — sin estado
 * interno, porque al reciclarse una fila se lo dejaría olvidado, y de
 * altura predecible, porque la etiqueta es UNA fila que no crece aunque
 * el nombre sea largo.
 */

/** Paso grande del toolbar, en unidades de diseño. */
const STEP = 256;

/* Medidas en unidades de diseño, espejo de `.cell` y `.cells`. No se
 * codifican en píxeles: `du()` las convierte leyendo la escala real, así
 * que la perilla de "texto grande" de Settings sigue funcionando. */
const CELL_DU = STEP;
const GAP_DU = 12; // --cv-grid-3
const PAD_DU = 12; // padding lateral de la fila
const LABEL_DU = 12; // --cv-lh-tech

/* Alto de una celda: miniatura cuadrada + hueco + una fila de etiqueta +
 * su padding. Es una estimación; el virtualizador la corrige midiendo la
 * fila real con `measureElement`. */
const CELL_H_DU = CELL_DU + 3 + LABEL_DU + 3 * 2;

function cellMeta(item: MediaItem): string {
  return formatSize(item.size);
}

export default function LibraryView() {
  const all = useLibrary((s) => s.items);
  const filter = useUi((s) => s.filter);
  const setView = useUi((s) => s.setView);

  /* El filtro del riel. Se aplica aquí y no en el store porque la lista
   * escaneada no cambia: lo que cambia es qué parte se enseña. */
  const items = useMemo(
    () => (filter === "all" ? all : all.filter((item) => item.kind === filter)),
    [all, filter],
  );
  const selectedId = useSelection((s) => s.selectedId);
  const select = useSelection((s) => s.select);

  /* La ficha se pide para el archivo elegido. `find` sobre la lista es
   * barato comparado con leer EXIF del disco, y evita duplicar el objeto
   * en el store de selección: el id manda. */
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const { meta, labels } = useMetadata(selected);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  /* El ancho decide cuántas columnas caben, así que hay que remedirlo
   * cuando cambia el tamaño de la ventana. */
  useEffect(() => {
    const el = scrollRef.current;
    if (el === null) return;

    const read = () => setWidth(el.clientWidth);
    read();

    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const columns = useMemo(() => {
    if (width === 0) return 1;
    const cell = du(CELL_DU);
    const gap = du(GAP_DU);
    const usable = width - du(PAD_DU) * 2;
    /* Caben n celdas y n-1 huecos. Al menos una: una ventana muy
     * estrecha daría cero columnas y una división por cero debajo. */
    return Math.max(1, Math.floor((usable + gap) / (cell + gap)));
  }, [width]);

  const rowCount = Math.ceil(items.length / columns);

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => du(CELL_H_DU) + du(GAP_DU),
    /* Cinco filas de margen: bastante para que un scroll normal no llegue
     * al hueco, y poco como para no pedir miniaturas que nadie mirará. */
    overscan: 5,
  });

  /* Una vez por render y no por celda: `pixelsFor` lee estilos
   * computados, y hacerlo 4.000 veces fuerza otros tantos reflows. */
  const pixels = pixelsFor(STEP);

  const back = (
    <>
      <button type="button" className="library-back cv-out" onClick={() => setView("home")}>
        {STRINGS.library.back}
      </button>
      {items.length > 0 && (
        <button type="button" className="library-back cv-out" onClick={() => setView("import")}>
          {STRINGS.import.action}
        </button>
      )}
    </>
  );

  if (items.length === 0) {
    return (
      <div className="library is-empty">
        <p className="library-empty">{STRINGS.scan.empty}</p>
        {back}
      </div>
    );
  }

  return (
    <div className="library">
      {/* La barra va FUERA del área desplazable. Dentro ocuparía sitio en
          el flujo y desplazaría el origen de las filas respecto a lo que
          el virtualizador calcula, que se ve como celdas cortadas arriba.
          Además no tiene por qué hacer scroll. */}
      <div className="library-bar">{back}</div>

      <div className="library-body">
        <div className="library-scroll" ref={scrollRef}>
          {/* El alto total lo fija el virtualizador, para que la barra
              de desplazamiento sea la real y no dé saltos al scroll. */}
          <div className="library-runway" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((row) => {
            const start = row.index * columns;
            const rowItems = items.slice(start, start + columns);

            return (
              <div
                key={row.key}
                className="library-row"
                data-index={row.index}
                ref={virtualizer.measureElement}
                style={{ transform: `translateY(${row.start}px)` }}
              >
                {rowItems.map((item) => (
                  <GalleryCell
                    key={item.id}
                    name={item.fileName}
                    meta={cellMeta(item)}
                    kind={item.kind === "video" ? "video" : "photo"}
                    size="lg"
                    state={item.id === selectedId ? "selected" : "idle"}
                    onSelect={() => select(item.id)}
                    /* Solo las imágenes piden miniatura. Un vídeo daría
                     * 400 y la celda parpadearía a rota: la cascada de
                     * vídeo (`.THM` hermano, o tira de película) es
                     * trabajo aparte. */
                    src={item.kind === "image" ? thumbUrl(item.path, pixels) : undefined}
                  />
                ))}
              </div>
            );
          })}
          </div>
        </div>

        {/* El panel derecho. `PLAN.md` §5 lo quiere de 216px y
            colapsable; de momento es fijo. */}
        <aside className="library-side">
          <MetaPanel meta={meta} labels={labels} />
        </aside>
      </div>
    </div>
  );
}
