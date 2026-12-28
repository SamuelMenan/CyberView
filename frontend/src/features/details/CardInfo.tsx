import "./CardInfo.css";

import VideoThumb from "../shared/VideoThumb";
import CardArt from "./CardArt";
import Histogram from "./Histogram";
import PhotoDetails from "./PhotoDetails";
import { useMetadata } from "../shared/useMetadata";
import { cameraCards } from "../../services/drives";
import { originalUrl } from "../../services/media";
import { pixelsFor, wholeThumbUrl } from "../../services/thumbs";
import { useDrives } from "../../store/drives";
import { useLibrary } from "../../store/library";
import { useSelection } from "../../store/selection";
import { rate, targets } from "../../store/targets";
import { useUi } from "../../store/ui";
import { StarRating } from "../../ui/Stars";
import { formatSize, STRINGS } from "../../strings";
import type { Drive } from "../../types/media";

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
 * panel, y lo pone `SidePanel`. En la referencia es serigrafía del
 * aparato, no una cabecera del panel.
 * ═══════════════════════════════════════════════════════════════════════ */

/** El paso grande: esta miniatura es la única de la pantalla que se mira. */
const ART_STEP = 256;

/** Para la tira de película del vídeo: `MOV001.MPG` -> `MPG`. */
function extensionOf(fileName: string): string | undefined {
  const dot = fileName.lastIndexOf(".");
  return dot <= 0 || dot === fileName.length - 1
    ? undefined
    : fileName.slice(dot + 1).toUpperCase();
}

/* El espacio de la tarjeta.
 *
 * Deliberadamente NO usa el patrón de una ficha que apila valores que se
 * describen solos —`ISO 100`, `F3.5`— porque eso es una pantalla de
 * cámara. Esto es una medida con rótulo, y el patrón para eso es el pozo
 * de clave/valor de `chrome.css`, el mismo de la pantalla de origen y del
 * plan de importación.
 */
function CardSpace({ drive }: { drive: Drive }) {
  const used = Math.max(0, drive.total - drive.available);
  const fraction = drive.total > 0 ? used / drive.total : 0;
  const percent = Math.round(fraction * 100);

  return (
    <div className="side-space">
      <div className="cv-well cv-in side-space-well">
        <span className="cv-well-key">{STRINGS.card.title}</span>
        <span className="cv-well-val">{drive.mount}</span>

        <span className="cv-well-key">{STRINGS.card.free}</span>
        <span className="cv-well-val">{formatSize(drive.available)}</span>
      </div>

      <div
        className="cv-progress cv-in"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={STRINGS.card.space}
      >
        <div className="cv-progress-fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export default function CardInfo() {
  const items = useLibrary((s) => s.items);
  const selectedId = useSelection((s) => s.selectedId);
  const view = useUi((s) => s.view);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const detailsFirst = view === "viewer" && selected?.kind === "image";
  const { meta, labels, fields } = useMetadata(selected);

  /* La tarjeta puesta, si la hay. Casi siempre cero o una. */
  const drives = useDrives((s) => s.drives);
  const card = cameraCards(drives)[0] ?? null;

  return (
    <div className={`card${detailsFirst ? " is-details-first" : ""}`}>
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
      {!detailsFirst && <div className="side-art cv-in" data-turns={selected?.turns || undefined}>
        {/* El vídeo también se ve aquí, parado en un fotograma. Antes este
            pozo se quedaba negro con un vídeo elegido, y un panel que se
            vacía justo cuando eliges algo se lee como que ha fallado.
            Ver `VideoPoster`. */}
        {selected !== null &&
          (selected.kind === "image" ? (
            <CardArt key={selected.path} src={wholeThumbUrl(selected.path, pixelsFor(ART_STEP))} alt={selected.fileName} />
          ) : (
            <VideoThumb
              key={selected.path}
              thumb={wholeThumbUrl(selected.path, pixelsFor(ART_STEP))}
              original={originalUrl(selected.path)}
              label={extensionOf(selected.fileName)}
            />
          ))}
      </div>}

      {!detailsFirst && (selected !== null ? (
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
      ))}

      {/* La ficha, solo con archivo. Una ficha EXIF sin sujeto son
          rótulos sueltos, y su propio mensaje de "sin datos" hablaría de
          una foto que no existe. */}
      {selected !== null && (
        <>
          <div className="side-rating">
            <StarRating value={selected.rating} onRate={(value) => rate(targets(), value)} />
            {selected.imported && <span className="side-done">{STRINGS.gallery.imported}</span>}
          </div>
          <PhotoDetails meta={meta} labels={labels} fields={fields}>
            {selected.kind === "image" && <Histogram path={selected.path} />}
          </PhotoDetails>
        </>
      )}

      {/* El medidor de la tarjeta, solo SIN archivo elegido.

          `VISUAL.md` §9 lo lleva pendiente desde la sesión 4, y no por
          estilo: pedía `sysinfo` en Rust, que ya existe.

          Va aquí y no en el riel izquierdo porque el riel mide 73du y
          "1.42 GB / 3.80 GB" no cabe. `SPEC.md` §18 lo dibujaba en un
          panel izquierdo de 176px que `tokens.light.css` declaró
          abandonado — el riel se quedó con ese hueco.

          Y cede el sitio a la ficha en vez de apilarse encima: el panel
          responde a "qué estoy mirando", y con una foto elegida la
          respuesta es la foto, no cuánto queda en la tarjeta. */}
      {selected === null && card !== null && <CardSpace drive={card} />}
    </div>
  );
}
