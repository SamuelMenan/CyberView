import "./CardInfo.css";

import MetaPanel from "./MetaPanel";
import { useMetadata } from "../hooks/useMetadata";
import { pixelsFor, thumbUrl } from "../services/thumbs";
import { useLibrary } from "../store/library";
import { useSelection } from "../store/selection";
import { formatSize } from "../strings";

/* ═══════════════════════════════════════════════════════════════════════
 * CardInfo — el panel derecho, como en la referencia.
 *
 * La referencia enseña, de arriba abajo: una miniatura grande del archivo
 * elegido, una fila azul a sangre con su nombre y su tamaño, y debajo
 * sitio libre. La ficha EXIF va al final, que es donde no estorba.
 *
 * Antes este panel era **solo** la ficha EXIF, así que el archivo
 * seleccionado no se veía por ninguna parte y el panel era una lista de
 * valores sueltos sin sujeto.
 *
 * El rótulo `CARD INFO` no está aquí: va impreso en el chasis, encima del
 * panel, y lo pone `ShellBody`. En la referencia es serigrafía del
 * aparato, no una cabecera del panel.
 * ═══════════════════════════════════════════════════════════════════════ */

/** El paso grande: esta miniatura es la única de la pantalla que se mira. */
const ART_STEP = 192;

export default function CardInfo() {
  const items = useLibrary((s) => s.items);
  const selectedId = useSelection((s) => s.selectedId);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const { meta, labels } = useMetadata(selected);

  return (
    <div className="card">
      {selected !== null && (
        <>
          {/* Un pozo con una imagen dentro, no una `GalleryCell`: la
              celda trae nombre recortado por el medio, banda de vídeo y
              estados de selección, y ninguno significa nada en un panel
              que ya dice cuál es el archivo. */}
          <div className="side-art cv-in">
            {selected.kind === "image" && (
              <img src={thumbUrl(selected.path, pixelsFor(ART_STEP))} alt="" />
            )}
          </div>

          {/* A sangre en `--cv-select`: en la referencia el azul toca los
              dos bordes del panel, sin margen. Es lo que la hace leer como
              "esto es lo seleccionado" y no como una fila más. */}
          <div className="side-row">
            <span className="side-name">{selected.fileName}</span>
            <span className="side-t">{formatSize(selected.size)}</span>
          </div>
        </>
      )}

      <MetaPanel meta={meta} labels={labels} />
    </div>
  );
}
