import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

import "./LibraryView.css";

import GalleryCell from "../components/GalleryCell";
import { originalUrl } from "../services/media";
import { pixelsFor, previewUrl, thumbUrl } from "../services/thumbs";
import { useLibrary } from "../store/library";
import { useSelection } from "../store/selection";
import { useSettings } from "../store/settings";
import { useUi } from "../store/ui";
import { formatSize, STRINGS } from "../strings";
import { du } from "../utils/metrics";
import { searchItems } from "../utils/search";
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

/* El paso lo elige el usuario en la barra del orbe; el store guarda 128
 * por defecto.
 *
 * 128 y no 256: medido sobre `referenciafinal copy.jpg`, una miniatura
 * ocupa unas 110 unidades. `PLAN.md` §5 habla de "128/192/256 px" y los
 * tokens lo tradujeron a unidades — que a escala 1,75 son 224/336/448 px.
 * Con el paso grande caben dos celdas por fila y la referencia enseña
 * seis o siete, así que el defecto es el que se parece a la referencia y
 * los otros dos están ahí para quien quiera mirar de cerca. */

/* Medidas en unidades de diseño, espejo de `.cell` y `.cells`. No se
 * codifican en píxeles: `du()` las convierte leyendo la escala real, así
 * que la perilla de "texto grande" de Settings sigue funcionando. */
const GAP_DU = 12; // --cv-grid-3
const PAD_DU = 12; // padding lateral de la fila
const LABEL_DU = 12; // --cv-lh-tech

/* Alto de una celda: miniatura cuadrada + hueco + una fila de etiqueta +
 * su padding. Es una estimación; el virtualizador la corrige midiendo la
 * fila real con `measureElement`. */
function cellHeightDu(step: number): number {
  return step + 3 + LABEL_DU + 3 * 2;
}

/* Qué token de tamaño le toca a cada paso. `GalleryCell` compone
 * `--cv-thumb-${size}`, así que el paso y el token tienen que ir a la par
 * o la celda mediría una cosa y la rejilla contaría otra. */
const SIZE_FOR_STEP = { 128: "sm", 192: "md", 256: "lg" } as const;

function cellMeta(item: MediaItem): string {
  return formatSize(item.size);
}

export default function LibraryView() {
  const all = useLibrary((s) => s.items);
  const cameraModel = useLibrary((s) => s.cameraModel);
  const root = useLibrary((s) => s.root);
  const filter = useUi((s) => s.filter);
  const query = useUi((s) => s.search);
  const step = useSettings((s) => s.thumbStep);

  /* El filtro del riel. Se aplica aquí y no en el store porque la lista
   * escaneada no cambia: lo que cambia es qué parte se enseña.
   *
   * La búsqueda va después del filtro y no al revés: teclear con VIDEOS
   * activo busca entre los vídeos, que es lo que dice la pantalla. */
  const items = useMemo(() => {
    const kind = filter === "all" ? all : all.filter((item) => item.kind === filter);
    return searchItems(kind, query, cameraModel);
  }, [all, cameraModel, filter, query]);
  const selectedId = useSelection((s) => s.selectedId);
  const select = useSelection((s) => s.select);
  const setView = useUi((s) => s.setView);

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
    const cell = du(step);
    const gap = du(GAP_DU);
    const usable = width - du(PAD_DU) * 2;
    /* Caben n celdas y n-1 huecos. Al menos una: una ventana muy
     * estrecha daría cero columnas y una división por cero debajo. */
    return Math.max(1, Math.floor((usable + gap) / (cell + gap)));
  }, [step, width]);

  /* Lo que sobra se reparte entre los huecos, no se acumula a la
   * derecha. Con celdas de ancho fijo y hueco fijo, el resto de la
   * división queda todo al final de la fila y se lee como una franja
   * negra pegada al borde — parece un fallo de pintado, no un margen. */
  const gap = useMemo(() => {
    if (width === 0 || columns <= 1) return du(GAP_DU);
    const usable = width - du(PAD_DU) * 2;
    const leftover = usable - columns * du(step);
    return Math.max(du(GAP_DU), leftover / (columns - 1));
  }, [columns, step, width]);

  const rowCount = Math.ceil(items.length / columns);

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => du(cellHeightDu(step)) + du(GAP_DU),
    /* Cinco filas de margen: bastante para que un scroll normal no llegue
     * al hueco, y poco como para no pedir miniaturas que nadie mirará. */
    overscan: 5,
  });

  /* Una vez por render y no por celda: `pixelsFor` lee estilos
   * computados, y hacerlo 4.000 veces fuerza otros tantos reflows.
   *
   * Y memoizado, que es lo que faltaba: este componente se re-renderiza en
   * CADA tick del virtualizador, o sea en cada fotograma de un scroll, y
   * también en cada clic de selección. "Una vez por render" resultaban ser
   * decenas de `getComputedStyle` por segundo sobre el elemento raíz. */
  const pixels = useMemo(() => pixelsFor(step), [step]);

  /* Elegir y abrir no son lo mismo: un clic marca —y el panel derecho
   * cambia— y un doble clic entra, como en cualquier explorador. Abrir
   * selecciona primero, porque el visor pasa por lo seleccionado. */
  const open = useCallback(
    (id: string) => {
      select(id);
      setView("viewer");
    },
    [select, setView],
  );

  if (items.length === 0) {
    /* Tres vacios distintos, y decir el equivocado manda a buscar un
     * fallo donde no lo hay:
     *
     *   sin fuente     no se ha abierto nada todavia
     *   sin medios     hay carpeta y no tiene nada que este programa lea
     *   sin resultados la busqueda no casa con nada
     *
     * El primero aparecio al dejar el riel puesto desde el arranque:
     * antes no habia forma de llegar aqui sin haber escaneado, asi que el
     * caso no existia y el mensaje de "esta carpeta no tiene fotos"
     * mandaba a revisar una carpeta que nadie habia elegido. */
    const empty =
      root === null
        ? { title: STRINGS.library.noSource, hint: STRINGS.library.noSourceHint }
        : query.trim() === ""
          ? { title: STRINGS.scan.empty, hint: STRINGS.library.emptyHint }
          : { title: STRINGS.toolbar.noMatches, hint: STRINGS.library.noMatchHint };

    return (
      <div className="library is-empty">
        <div className="cv-empty">
          <p className="cv-empty-title">{empty.title}</p>
          <p className="cv-empty-sub">{empty.hint}</p>
        </div>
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
                    size={SIZE_FOR_STEP[step]}
                    state={item.id === selectedId ? "selected" : "idle"}
                    id={item.id}
                    /* Las MISMAS dos funciones para las cuatrocientas
                       celdas. Una flecha en línea aquí sería un prop nuevo
                       por celda y por fotograma de scroll, y dejaría el
                       `memo` de la celda sin efecto. De ahí que reciban el
                       id en vez de cerrar sobre él. */
                    onSelect={select}
                    onOpen={open}
                    /* Los dos piden miniatura, también el vídeo: para él
                       `cvthumb://` sirve el `.THM` que dejó la cámara. Si
                       no lo hay responde 404 y la celda baja al siguiente
                       nivel, que es el original parado en un fotograma.
                       La cascada entera está en `VideoThumb`. */
                    src={thumbUrl(item.path, pixels)}
                    /* La primera pasada: la vista previa del EXIF, que
                       llega en un milisegundo y tapa el hueco mientras se
                       decodifica la de arriba. Solo para fotos — un vídeo
                       no lleva EXIF que leer, y su cascada es otra. */
                    preview={item.kind === "image" ? previewUrl(item.path, pixels) : undefined}
                    poster={item.kind === "video" ? originalUrl(item.path) : undefined}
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
