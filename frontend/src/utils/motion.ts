/* Movimiento desde el código: solo lo que el CSS no puede hacer por su
 * cuenta, que es animar algo que se va o que viene de otro sitio.
 *
 * Todo se anima con `transform`, `opacity` y `clip-path`, que no recolocan
 * nada: la aplicación ya está en su sitio definitivo desde el primer
 * fotograma y se puede pulsar mientras el dibujo llega. */

/** Los muelles de `styles/motion.css`. */
export type Spring = "press" | "move" | "wide";

let awake = false;

/** Lo que ya estaba al abrir el programa no entra: aparece puesto. */
export function wakeMotion(): void {
  awake = true;
}

export function canMove(): boolean {
  return awake && typeof Element.prototype.animate === "function"
    && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function timing(spring: Spring): { duration: number; easing: string } {
  const style = getComputedStyle(document.documentElement);
  const time = style.getPropertyValue(`--cv-${spring}-time`).trim();
  const amount = parseFloat(time) || 0;
  return {
    /* Vite escribe `.42s` donde la hoja dice `420ms`. */
    duration: time.endsWith("ms") ? amount : amount * 1000,
    easing: style.getPropertyValue(`--cv-${spring}-curve`).trim() || "ease-out",
  };
}

/** Anima y devuelve la animación, o `null` si no toca moverse. */
export function play(target: Element, frames: Keyframe[], spring: Spring, delay = 0): Animation | null {
  if (!canMove()) return null;
  return target.animate(frames, { ...timing(spring), delay, fill: "backwards" });
}

/** Cambia algo de toda la ventana fundiendo lo de antes en lo de ahora. */
export function crossfade(change: () => void): void {
  if (!canMove() || typeof document.startViewTransition !== "function" || document.hidden) {
    change();
    return;
  }
  /* Si se cancela —otro cambio encima— el cambio se aplica igual. */
  document.startViewTransition(change).ready.catch(() => {});
}

/* ── Lo que se va ──────────────────────────────────────────────────────
 * React quita un elemento de golpe. Para verlo marcharse se deja en su
 * sitio una copia sin vida, que se anima y se borra sola. */

/** Una copia que no carga, no suena y no se puede pulsar. */
export function copyOf(source: Element): HTMLElement {
  /* En un documento aparte: clonar un `<video>` aquí lo pondría a sonar. */
  const still = document.implementation.createHTMLDocument("").importNode(source, true) as HTMLElement;
  const videos = [...source.querySelectorAll("video")];
  [...still.querySelectorAll("video")].forEach((copy, index) => {
    const frame = frameOf(videos[index]);
    frame.className = copy.className;
    copy.replaceWith(frame);
  });
  for (const element of still.querySelectorAll("[id], [name]")) {
    element.removeAttribute("id");
    element.removeAttribute("name");
  }
  return document.adoptNode(still);
}

/** El fotograma que está enseñando un vídeo. */
export function frameOf(video: HTMLVideoElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1280 / (video.videoWidth || 1));
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Una caja para copias, puesta en `host` justo donde está `rect`. */
export function ghostBox(host: HTMLElement, rect: DOMRect, where: "over" | "under" = "over"): HTMLDivElement {
  const box = document.createElement("div");
  const origin = host.getBoundingClientRect();
  box.dataset.ghost = "";
  box.setAttribute("aria-hidden", "true");
  box.inert = true;
  Object.assign(box.style, {
    position: "absolute",
    left: `${rect.left - origin.left - host.clientLeft}px`,
    top: `${rect.top - origin.top - host.clientTop}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    overflow: "hidden",
    pointerEvents: "none",
    zIndex: where === "over" ? "4" : "0",
  });
  if (where === "over") host.append(box);
  else host.prepend(box);
  return box;
}

/** Borra la caja cuando acabe la animación, o ya si no hay ninguna. */
export function dropAfter(box: Element, animation: Animation | null): void {
  if (!animation) {
    box.remove();
    return;
  }
  animation.finished.catch(() => {}).finally(() => box.remove());
}
