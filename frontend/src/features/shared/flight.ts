/* El viaje de una foto entre la galería y el visor, y de una a la
 * siguiente. Quien se va deja aquí de dónde sale; quien llega lo recoge.
 * Galería y visor no se conocen: solo comparten esta nota. */
import { canMove, dropAfter, frameOf, ghostBox, play } from "../../utils/motion";

/** Una imagen suelta y el sitio exacto que ocupaba en la pantalla. */
export interface Shot {
  id: string;
  picture: HTMLElement;
  rect: DOMRect;
  /** Cuánto le faltaba para llegar a su sitio, si venía deslizándose. */
  offset: number;
}

/** Cuánto vale una nota: entre el doble clic y el visor hay milisegundos. */
const FRESH_MS = 500;

/** De dónde sale lo que se abre. Un vídeo trae su miniatura, porque hasta
 * que empieza no tiene nada que enseñar. */
export interface Opening { rect: DOMRect; still: HTMLElement | null }

let opening: (Opening & { id: string; at: number }) | null = null;
let leaving: Shot | null = null;

/** Lo que ocupa de verdad una imagen encajada en su caja. */
export function containedRect(box: DOMRect, ratio: number): DOMRect {
  const width = Math.min(box.width, box.height * ratio);
  const height = width / ratio;
  return new DOMRect(box.x + (box.width - width) / 2, box.y + (box.height - height) / 2, width, height);
}

function ratioOf(media: Element): number {
  const [width, height] = media instanceof HTMLImageElement ? [media.naturalWidth, media.naturalHeight]
    : media instanceof HTMLVideoElement ? [media.videoWidth, media.videoHeight]
    : [0, 0];
  return width > 0 && height > 0 ? width / height : 4 / 3;
}

/** La imagen de una celda: la miniatura buena, o la previa si aún no está. */
function pictureIn(cell: Element): Element | null {
  const shot = cell.querySelector<HTMLImageElement>(".cell-shot");
  if (shot && shot.naturalWidth > 0) return shot;
  return cell.querySelector(".cell-preview, .cell-well video, .cell-well img");
}

/** El hueco de una celda donde se ve la foto. */
function rectIn(cell: Element, ratio?: number): DOMRect | null {
  const well = cell.querySelector(".cell-well");
  if (!well) return null;
  const media = pictureIn(cell);
  return containedRect(well.getBoundingClientRect(), ratio ?? (media ? ratioOf(media) : 4 / 3));
}

export function noteOpening(id: string, cell: Element | null): void {
  /* Girada, la celda y el visor no la colocan igual: aparece sin viajar. */
  const rect = cell && !cell.querySelector("[data-turns]") && rectIn(cell);
  if (!rect || !canMove()) { opening = null; return; }
  const media = pictureIn(cell);
  const still = !media?.closest(".video-thumb") ? null
    : media instanceof HTMLVideoElement ? (media.videoWidth > 0 ? frameOf(media) : null)
    : media.cloneNode() as HTMLElement;
  opening = { id, rect, still, at: performance.now() };
}

export function takeOpening(id: string): Opening | null {
  const note = opening;
  opening = null;
  return note?.id === id && performance.now() - note.at < FRESH_MS ? note : null;
}

function offsetOf(media: Element): number {
  const carrier = media.closest(".photo-viewer, .video-viewer") ?? media;
  const frame = carrier.parentElement?.getBoundingClientRect();
  const at = carrier.getBoundingClientRect();
  return frame && Math.abs(at.width - frame.width) < 1 ? at.left - frame.left : 0;
}

/** Al quitar una foto o un vídeo de la pantalla, justo antes de que se vaya. */
export function noteLeaving(id: string, media: HTMLImageElement | HTMLVideoElement | null, turned = false): void {
  if (!media || !canMove()) return;
  let picture: HTMLElement;
  let rect = media.getBoundingClientRect();
  if (media instanceof HTMLVideoElement) {
    if (media.videoWidth === 0) return;
    picture = frameOf(media);
    rect = containedRect(rect, ratioOf(media));
  } else {
    if (media.naturalWidth === 0) return;
    const copy = new Image();
    copy.decoding = "sync";
    copy.src = media.currentSrc || media.src;
    picture = copy;
    if (!media.classList.contains("photo-image")) rect = containedRect(rect, ratioOf(media));
    /* Girada, su caja no es la de la foto: que se vaya sin viajar. */
    if (turned) picture.dataset.turned = "";
  }
  if (rect.width === 0) return;
  leaving = { id, picture, rect, offset: offsetOf(media) };
  /* Solo sirve a lo que se monta en este mismo cambio. */
  queueMicrotask(() => { leaving = null; });
}

export function takeLeaving(): Shot | null {
  const shot = leaving;
  leaving = null;
  return shot;
}

/** Pone la imagen donde estaba, dentro de una caja que la recorta. */
export function showShot(host: HTMLElement, { picture, rect }: Shot, frame: DOMRect): HTMLDivElement {
  const box = ghostBox(host, frame);
  Object.assign(picture.style, {
    position: "absolute",
    left: `${rect.left - frame.left}px`,
    top: `${rect.top - frame.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    maxWidth: "none",
    transformOrigin: "0 0",
  });
  box.append(picture);
  return box;
}

/** Lleva un elemento de donde se veía a donde está, o al revés. */
export function between(from: DOMRect, to: DOMRect): string {
  return `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width}, ${to.height / from.height})`;
}

/** Vuelve a su celda: vuela encima de la galería y le deja el sitio. */
export function land(box: HTMLElement, shot: Shot, cell: Element | null): void {
  const target = cell && rectIn(cell, shot.rect.width / shot.rect.height);
  if (!target || shot.picture.dataset.turned !== undefined) {
    dropAfter(box, play(box, [{ opacity: 1 }, { opacity: 0 }], "press"));
    return;
  }
  const well = cell.querySelector<HTMLElement>(".cell-well");
  /* Mientras viaja, en su hueco no puede haber otra igual. */
  well?.setAttribute("data-awaiting", "");
  const flight = play(shot.picture, [{ transform: "none" }, { transform: between(shot.rect, target) }], "wide");
  if (flight) flight.effect?.updateTiming({ fill: "both" });
  /* Si la galería se mueve, el sitio ya no es ese. */
  const settle = () => flight?.finish();
  const host = box.parentElement;
  host?.addEventListener("wheel", settle, { once: true, passive: true });
  const done = () => {
    host?.removeEventListener("wheel", settle);
    well?.removeAttribute("data-awaiting");
    box.remove();
  };
  if (flight) flight.finished.then(done, done);
  else done();
}
