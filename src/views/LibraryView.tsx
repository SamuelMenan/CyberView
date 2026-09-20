import "./LibraryView.css";

import GalleryCell from "../components/GalleryCell";
import { pixelsFor, thumbUrl } from "../services/thumbs";
import { useLibrary } from "../store/library";
import { useUi } from "../store/ui";
import { formatSize, STRINGS } from "../strings";
import type { MediaItem } from "../types/media";

/* La cuadrícula.
 *
 * PENDIENTE — sin virtualizar. `PLAN.md` §4 manda
 * `@tanstack/react-virtual`, y con 4.000 celdas esto tumba el WebView.
 * Se deja plano en esta unidad para poder ver que las miniaturas llegan;
 * virtualizar es lo siguiente y queda contenido aquí dentro, porque
 * GalleryCell ya se diseñó sin estado y con altura predecible
 * precisamente para eso.
 */

/** Paso grande del toolbar, en unidades de diseño. El selector de tamaño
 * viene luego. `pixelsFor` lo traduce a los píxeles que de verdad hacen
 * falta: la escala del chasis y la densidad de pantalla lo multiplican. */
const STEP = 256;

function cellMeta(item: MediaItem): string {
  return formatSize(item.size);
}

export default function LibraryView() {
  const items = useLibrary((s) => s.items);
  /* Se calcula una vez por render y no por celda: es una lectura de
   * estilos computados, y hacerla 4.000 veces fuerza otros tantos
   * reflows. */
  const pixels = pixelsFor(STEP);
  const setView = useUi((s) => s.setView);

  const back = (
    <button type="button" className="library-back cv-out" onClick={() => setView("home")}>
      {STRINGS.library.back}
    </button>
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
      <div className="library-bar">{back}</div>
      <div className="cells">
        {items.map((item) => (
          <GalleryCell
            key={item.id}
            name={item.fileName}
            meta={cellMeta(item)}
            kind={item.kind === "video" ? "video" : "photo"}
            size="lg"
            /* Solo las imágenes piden miniatura. Un vídeo pedida una
             * daría 400 y la celda parpadearía a rota: la cascada de
             * vídeo (`.THM` hermano, o tira de película) es trabajo
             * aparte, así que hasta entonces se queda sin `src`. */
            src={item.kind === "image" ? thumbUrl(item.path, pixels) : undefined}
          />
        ))}
      </div>
    </div>
  );
}
