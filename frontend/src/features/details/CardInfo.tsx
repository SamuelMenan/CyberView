import "./CardInfo.css";

import VideoThumb from "../shared/VideoThumb";
import CardArt from "./CardArt";
import Histogram from "./Histogram";
import Lens from "./Lens";
import PhotoDetails, { Pair } from "./PhotoDetails";
import { useMetadata } from "../shared/useMetadata";
import { cameraCards } from "../../services/drives";
import { originalUrl } from "../../services/media";
import { pixelsFor, wholeThumbUrl } from "../../services/thumbs";
import { useDrives } from "../../store/drives";
import { useLibrary } from "../../store/library";
import { useSelection } from "../../store/selection";
import { rate, targets } from "../../store/targets";
import { StarRating } from "../../ui/Stars";
import { formatSize, STRINGS } from "../../strings";
import type { Drive } from "../../types/media";

/* CardInfo — el panel derecho: el objetivo con la foto detrás, sus datos y la
 * silueta de luz al pie. Lo demás, al bajar. Es el mismo en la galería y en el
 * visor.
 *
 * El rótulo no está aquí: lo pone `SidePanel`. */

/** El paso grande: esta miniatura es la única de la pantalla que se mira. */
const ART_STEP = 256;
/** Sin foto, el objetivo espera casi cerrado. */
const IDLE = 11;

/** El espacio de la tarjeta. */
function CardSpace({ drive }: { drive: Drive }) {
  const used = Math.max(0, drive.total - drive.available);
  const fraction = drive.total > 0 ? used / drive.total : 0;
  const percent = Math.round(fraction * 100);

  return (
    <div className="side-space">
      <dl className="photo-detail-list">
        <Pair label={STRINGS.card.title} value={drive.mount} />
        <Pair label={STRINGS.card.free} value={formatSize(drive.available)} />
      </dl>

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

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const { meta, labels, fields, previous, reading } = useMetadata(selected);

  /* La tarjeta puesta, si la hay. Casi siempre cero o una. */
  const drives = useDrives((s) => s.drives);
  const card = cameraCards(drives)[0] ?? null;

  const thumb = selected === null ? undefined : wholeThumbUrl(selected.path, pixelsFor(ART_STEP));
  const known = previous?.meta ?? meta;
  /* Sin foto, o mientras se lee la primera, espera casi cerrado. Un vídeo, o
   * una foto que no dice su apertura, lo abren del todo. */
  const fNumber = selected === null ? IDLE
    : selected.kind === "video" ? null
    : known.fNumber ?? (reading ? IDLE : null);
  return (
    <div className="card">
      <div className="side-art">
        <Lens fNumber={fNumber} turns={selected?.turns}>
          {selected !== null && thumb !== undefined && (selected.kind === "image"
            ? <CardArt key={selected.path} src={thumb} alt={selected.fileName} />
            : <VideoThumb key={selected.path} thumb={thumb} original={originalUrl(selected.path)} />)}
        </Lens>
      </div>
      <div className={`side-row${selected === null ? " is-empty" : ""}`}>
        <span className="side-name">{selected?.fileName ?? STRINGS.meta.noSelection}</span>
        {selected !== null && <span className="side-t">{formatSize(selected.size)}</span>}
      </div>

      {selected !== null && (
        <>
          <div className="side-rating">
            <StarRating value={selected.rating} onRate={(value) => rate(targets(), value)} />
            {selected.imported && <span className="side-done">{STRINGS.gallery.imported}</span>}
          </div>
          <PhotoDetails meta={known} labels={labels} fields={previous?.fields ?? fields}
            waiting={previous !== null}>
            {selected.kind === "image" && <Histogram path={selected.path} />}
          </PhotoDetails>
        </>
      )}

      {/* La tarjeta, solo sin archivo elegido: el panel responde a "qué estoy
          mirando", y con una foto la respuesta es la foto. */}
      {selected === null && card !== null && <CardSpace drive={card} />}
    </div>
  );
}
