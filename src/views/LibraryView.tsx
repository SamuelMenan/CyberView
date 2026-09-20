import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

import "./LibraryView.css";

import GalleryCell from "../components/GalleryCell";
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

/* Paso del toolbar, en unidades de diseño.
 *
 * 128 y no 256: medido sobre `referenciafinal copy.jpg`, una miniatura
 * ocupa unas 110 unidades. `PLAN.md` §5 habla de "128/192/256 px" y los
 * tokens lo tradujeron a unidades — que a escala 1,75 son 224/336/448 px.
 * Con el paso grande caben dos celdas por fila y la referencia enseña
 * seis o siete. El selector de tamaño (parte 6) hará esto elegible; el
 * valor por defecto es el que se parece a la referencia. */
const STEP = 128;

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

  /* El filtro del riel. Se aplica aquí y no en el store porque la lista
   * escaneada no cambia: lo que cambia es qué parte se enseña. */
  const items = useMemo(
    () => (filter === "all" ? all : all.filter((item) => item.kind === filter)),
    [all, filter],
  );
  const selectedId = useSelection((s) => s.selectedId);
  const select = useSelection((s) => s.select);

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

  /* Lo que sobra se reparte entre los huecos, no se acumula a la
   * derecha. Con celdas de ancho fijo y hueco fijo, el resto de la
   * división queda todo al final de la fila y se lee como una franja
   * negra pegada al borde — parece un fallo de pintado, no un margen. */
  const gap = useMemo(() => {
    if (width === 0 || columns <= 1) return du(GAP_DU);
    const usable = width - du(PAD_DU) * 2;
    const leftover = usable - columns * du(CELL_DU);
    return Math.max(du(GAP_DU), leftover / (columns - 1));
  }, [columns, width]);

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

  if (items.length === 0) {
    return (
      <div className="library is-empty">
        <p className="library-empty">{STRINGS.scan.empty}</p>
      </div>
    );
  }

  return (
    <div className="library">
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
                style={{ transform: `translateY(${row.start}px)`, gap }}
              >
                {rowItems.map((item) => (
                  <GalleryCell
                    key={item.id}
                    name={item.fileName}
                    meta={cellMeta(item)}
                    kind={item.kind === "video" ? "video" : "photo"}
                    size="sm"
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

      </div>
    </div>
  );
}
