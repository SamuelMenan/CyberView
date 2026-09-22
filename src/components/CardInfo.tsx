import "./CardInfo.css";

import MetaPanel from "./MetaPanel";
import VideoThumb from "./VideoThumb";
import { useMetadata } from "../hooks/useMetadata";
import { originalUrl } from "../services/media";
import { pixelsFor, thumbUrl } from "../services/thumbs";
import { useLibrary } from "../store/library";
import { useSelection } from "../store/selection";
import { formatSize, STRINGS } from "../strings";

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

/** Para la tira de película del vídeo: `MOV001.MPG` -> `MPG`. */
function extensionOf(fileName: string): string | undefined {
  const dot = fileName.lastIndexOf(".");
  return dot <= 0 || dot === fileName.length - 1
    ? undefined
    : fileName.slice(dot + 1).toUpperCase();
}

export default function CardInfo() {
  const items = useLibrary((s) => s.items);
  const selectedId = useSelection((s) => s.selectedId);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const { meta, labels } = useMetadata(selected);

  return (
    <div className="card">
      {/* El pozo y la fila están SIEMPRE, con archivo o sin él.

          Antes el panel entero no existía hasta que había datos, y con él
          aparecían el riel y la barra de herramientas: la aplicación se
          montaba a trozos delante del usuario. Un panel vacío dice "aquí
          va la ficha del archivo"; un panel que no está no dice nada, y
          encima mueve todo lo demás el día que llega.

          Un pozo con una imagen dentro, no una `GalleryCell`: la celda
          trae nombre recortado por el medio, banda de vídeo y estados de
          selección, y ninguno significa nada en un panel que ya dice cuál
          es el archivo. */}
      <div className="side-art cv-in">
        {/* El vídeo también se ve aquí, parado en un fotograma. Antes este
            pozo se quedaba negro con un vídeo elegido, y un panel que se
            vacía justo cuando eliges algo se lee como que ha fallado.
            Ver `VideoPoster`. */}
        {selected !== null &&
          (selected.kind === "image" ? (
            <img src={thumbUrl(selected.path, pixelsFor(ART_STEP))} alt="" />
          ) : (
            <VideoThumb
              key={selected.path}
              thumb={thumbUrl(selected.path, pixelsFor(ART_STEP))}
              original={originalUrl(selected.path)}
              label={extensionOf(selected.fileName)}
            />
          ))}
      </div>

      {selected !== null ? (
        /* A sangre en `--cv-select`: en la referencia el azul toca los
           dos bordes del panel, sin margen. Es lo que la hace leer como
           "esto es lo seleccionado" y no como una fila más. */
        <div className="side-row">
          <span className="side-name">{selected.fileName}</span>
          <span className="side-t">{formatSize(selected.size)}</span>
        </div>
      ) : (
        /* Sin azul: no hay nada seleccionado, y pintar la fila de
           selección sería afirmar lo contrario. */
        <div className="side-row is-empty">
          <span className="side-name">{STRINGS.meta.noSelection}</span>
        </div>
      )}

      {/* La ficha, solo con archivo. Una ficha EXIF sin sujeto son
          rótulos sueltos, y su propio mensaje de "sin datos" hablaría de
          una foto que no existe. */}
      {selected !== null && <MetaPanel meta={meta} labels={labels} />}
    </div>
  );
}
