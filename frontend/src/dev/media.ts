/* ═══════════════════════════════════════════════════════════════════════
 * La sonda de vídeo: Ctrl+Shift+M.
 *
 * # Por qué existe
 *
 * Porque "no se ve nada" es el síntoma que no distingue una causa de otra,
 * y esta aplicación no tiene consola a la vista: es una ventana sin marco
 * de sistema. Ya pasó con el canto —cuatro intentos de arreglar lo que no
 * era— y volvió a pasar con las miniaturas de vídeo, donde entre "el
 * archivo no se puede decodificar", "el protocolo respondió 413" y "la
 * petición se quedó colgada" no hay ninguna diferencia visible.
 *
 * Un `<video>` sí sabe cuál de las tres le pasó: lo dice en `error.code`,
 * `networkState` y `readyState`. Esto solo lo lee y lo pinta encima, para
 * que una captura de la ventana valga como prueba. Es el mismo trato que
 * `installEdgeDebug` (Ctrl+Shift+E) y que la pantalla de caída.
 *
 * Sin pulsar el atajo no toca un solo píxel.
 * ═══════════════════════════════════════════════════════════════════════ */

import { usePlayable } from "../store/playable";

/* Los cuatro de `MediaError`, en cristiano. El número por sí solo obliga
 * a buscarlo, y el que importa distinguir es el último: SRC_NOT_SUPPORTED
 * es "no sé decodificar esto", y NETWORK es "no me lo han servido bien" —
 * una es un códec y la otra es nuestro protocolo. */
const MEDIA_ERROR = [
  "?",
  "1 ABORTED (lo canceló la página)",
  "2 NETWORK (falló la descarga: mira cvmedia://)",
  "3 DECODE (empezó y se rompió al decodificar)",
  "4 SRC_NOT_SUPPORTED (formato o códec que WebView2 no abre)",
];

/* `networkState` y `readyState` son los que delatan una petición colgada:
 * LOADING para siempre con HAVE_NOTHING es exactamente eso. */
const NETWORK = ["0 EMPTY", "1 IDLE", "2 LOADING", "3 NO_SOURCE"];
const READY = [
  "0 HAVE_NOTHING",
  "1 HAVE_METADATA",
  "2 HAVE_CURRENT_DATA",
  "3 HAVE_FUTURE_DATA",
  "4 HAVE_ENOUGH_DATA",
];

function label(table: string[], index: number): string {
  return table[index] ?? String(index);
}

/** La última parte de la URL, que es lo único que identifica al archivo. */
function tail(url: string): string {
  const decoded = (() => {
    try {
      return decodeURIComponent(url);
    } catch {
      return url;
    }
  })();
  const cut = decoded.lastIndexOf("\\");
  return cut === -1 ? decoded : decoded.slice(cut + 1);
}

const SEP = String.fromCharCode(10, 10);

/* El estado de la conversión a copia reproducible.
 *
 * Es la otra mitad de la respuesta cuando un vídeo no se ve: el elemento
 * dice que no tiene imagen, y esto dice si Windows llegó a intentar hacer
 * una copia, hasta dónde llegó y, si falló, **en qué paso y con qué
 * código**.
 *
 * Ese detalle solo existe en compilación de desarrollo y no aparece en
 * ninguna pantalla del producto: `AGENTS.md` prohíbe enseñar un error
 * técnico al usuario, y esto no es una pantalla del producto. */
function conversion(): string {
  const { path, status, fraction, copy, error } = usePlayable.getState();

  if (status === "idle") {
    return "conversion: no pedida (el video se ve, o todavia no se ha abierto)";
  }

  const lines = [`conversion: ${status}  ${Math.round(fraction * 100)}%`];
  if (path !== null) lines.push(`    origen   ${tail(path)}`);
  if (copy !== null) lines.push(`    copia    ${tail(copy)}`);
  if (error !== null) lines.push(`    fallo    ${error}`);

  return lines.join(String.fromCharCode(10));
}

function report(): string {
  const videos = [...document.querySelectorAll("video")];
  if (videos.length === 0) {
    return "no hay ningun <video> montado." + SEP + conversion();
  }

  return videos
    .map((el, i) => {
      const src = el.currentSrc || el.getAttribute("src") || "(sin src)";
      const lines = [
        `[${i + 1}] ${tail(src)}`,
        `    error    ${el.error === null ? "ninguno" : label(MEDIA_ERROR, el.error.code)}`,
        `    network  ${label(NETWORK, el.networkState)}`,
        `    ready    ${label(READY, el.readyState)}`,
        `    tiempo   ${el.currentTime.toFixed(2)} / ${Number.isFinite(el.duration) ? el.duration.toFixed(2) : "?"}`,
        `    tamano   ${el.videoWidth}x${el.videoHeight}`,
      ];
      /* El mensaje de Chromium, cuando lo hay: dice el demuxer exacto. */
      if (el.error !== null && el.error.message !== "") {
        lines.push(`    detalle  ${el.error.message}`);
      }
      return lines.join("\n");
    })
    .join(SEP)
    .concat(SEP + conversion());
}

let panel: HTMLElement | null = null;

function toggle(): void {
  if (panel !== null) {
    panel.remove();
    panel = null;
    return;
  }

  panel = document.createElement("pre");
  /* Estilos en línea a propósito: esto no es parte del sistema visual, no
   * debe heredar nada suyo ni ensuciar sus hojas. */
  panel.style.cssText = [
    "position:fixed",
    "left:8px",
    "top:8px",
    "z-index:2147483646",
    "margin:0",
    "padding:8px 10px",
    "max-width:70vw",
    "max-height:90vh",
    "overflow:auto",
    "background:#000",
    "color:#0f0",
    "font:12px/1.45 Consolas,monospace",
    "white-space:pre",
    "pointer-events:none",
    "border:1px solid #0f0",
  ].join(";");
  panel.textContent = `— video (Ctrl+Shift+M) —\n\n${report()}`;
  document.body.appendChild(panel);
}

/** Registra el atajo. Se llama siempre desde `main.tsx`. */
export function installMediaProbe(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  window.addEventListener("keydown", (event) => {
    if (!event.ctrlKey || !event.shiftKey) return;
    if (event.key.toLowerCase() !== "m") return;
    event.preventDefault();
    toggle();
  });
}
