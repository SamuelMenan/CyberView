/* Datos de mentira para poder MIRAR la aplicación.
 *
 * # Por qué existe
 *
 * El sistema visual se revisa en Chrome (`VISUAL.md` §8), pero en Chrome
 * no hay Tauri: no se puede escanear, así que todas las pantallas salen
 * vacías. Y la referencia muestra una ventana **poblada** — miniaturas en
 * la cuadrícula, un archivo seleccionado, recuentos en la franja de
 * estado.
 *
 * Comparar una app vacía contra una referencia llena no sirve, y eso es
 * exactamente cómo se colaron varios fallos: se describió el modo
 * completo durante rondas sin haberlo visto nunca.
 *
 * # Cómo se enciende
 *
 * `?demo=1`. Nada más. Sin ese parámetro este archivo no toca un solo
 * store, así que no puede afectar a la aplicación de verdad.
 *
 * Se combina con `?mode=min` / `?mode=full`, que ya existía, con
 * `?copying=1`, que deja una importación a medias, con `?source=1`, que
 * se queda en la pantalla de origen con una tarjeta enchufada, y con
 * `?edge=1`, que pinta body de magenta y saca por consola las métricas
 * del canto.
 */

import { lastPolygonBounds } from "../services/shape";
import { setStandIn } from "../services/standIn";
import { clientOffset, windowOuterSize, windowPhysicalSize } from "../services/window";
import { useImportRun } from "../store/importRun";
import { useDrives } from "../store/drives";
import { useLibrary } from "../store/library";
import { useSelection } from "../store/selection";
import { useUi } from "../store/ui";
import type { MediaItem } from "../types/media";

export function isDemo(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("demo") === "1";
}

export function isEdgeDebug(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("edge") === "1";
}

/* ═══════════════════════════════════════════════════════════════════════
 * Diagnóstico del canto.
 *
 * # Por qué se ve EN PANTALLA y no solo en la consola
 *
 * Una ventana de Tauri no tiene barra de direcciones, así que pedir «ábrelo
 * con `?edge=1`» era pedir algo que no se puede hacer sin tocar el código.
 * Y el informe iba a `console.log`, que en esa ventana tampoco se ve sin
 * abrir las herramientas de desarrollo. Resultado: pedí tres veces una
 * prueba que era imposible de dar, y seguimos discutiendo sobre capturas.
 *
 * Ahora se enciende con **Ctrl+Shift+E** y se dibuja encima de todo. Una
 * captura de la ventana basta como prueba.
 *
 * # Por qué magenta
 *
 * `#ff00ff` no existe en ninguna paleta del proyecto, así que un píxel
 * magenta es —sin lugar a interpretación— un píxel que la región de la
 * ventana conserva y el SVG no pinta.
 * ═══════════════════════════════════════════════════════════════════════ */

const EDGE_MAGENTA = "#ff00ff";

let edgeOn = false;
let edgePanel: HTMLElement | null = null;
let edgeLines: string[] = [];
let edgeObserver: ResizeObserver | null = null;

/* El fondo REAL, capturado una sola vez antes de pintar magenta.
 *
 * Se guarda porque el informe se refresca —al redimensionar— y en esos
 * refrescos `body` ya es magenta: la línea que tenía que delatar una
 * ventana vieja acababa diciendo `rgb(255, 0, 255)`, que no delata nada. */
let bodyBefore = "";

/** Cada línea va a la consola Y al panel: la captura es la prueba. */
function report(line: string): void {
  edgeLines.push(line);
  console.log(`[edge] ${line}`);
}

function paintPanel(): void {
  if (edgePanel !== null) edgePanel.textContent = edgeLines.join("\n");
}

function makePanel(): HTMLElement {
  const el = document.createElement("pre");
  /* Estilos en línea a propósito: esto no es parte del sistema visual, no
   * debe heredar nada suyo ni ensuciar sus hojas. */
  el.style.cssText = [
    "position:fixed",
    "top:8px",
    "right:8px",
    "z-index:2147483647",
    "margin:0",
    "padding:8px 10px",
    "max-width:60vw",
    "background:#000",
    "color:#0f0",
    "font:12px/1.45 Consolas,monospace",
    "white-space:pre",
    "pointer-events:none",
    "border:1px solid #0f0",
  ].join(";");
  return el;
}

/* Las dos líneas que dicen si ESTA ventana tiene el arreglo del canto.
 *
 * El fondo se lee ANTES de pintarlo de magenta, o diría magenta. Hace
 * falta porque ya pasó: una captura del canto midió `#F4F7FC` —el
 * `--cv-face` de antes del arreglo— y se leyó como que el arreglo
 * fallaba, cuando lo que decía es que esa ventana no lo tenía. */
function sanityLines(): string[] {
  const body = bodyBefore;
  const stale = body === "rgb(239, 244, 251)";
  const stroke = document.querySelector('.shell-frame path[stroke-width="2"]');

  return [
    `body: ${body} ${stale ? "<- VENTANA VIEJA" : "(al dia)"}`,
    `trazo interior: ${stroke !== null ? "presente (al dia)" : "AUSENTE <- VENTANA VIEJA"}`,
  ];
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Devuelve `false` mientras el SVG no esté listo, para reintentar. */
function measure(): boolean {
  const shell = document.querySelector<HTMLElement>(".casing-body");
  const svg = document.querySelector<SVGSVGElement>(".shell-frame");
  if (!shell || !svg) return false;

  const shellRect = shell.getBoundingClientRect();
  const svgRect = svg.getBoundingClientRect();

  /* `VISUAL.md` §8: no creerse una medida si el SVG no se ha re-medido. En
   * una pestaña sin frames se queda con el tamaño anterior, y entonces se
   * comparan cajas de una geometría contra una silueta de otra. */
  if (shellRect.width === 0 || Math.abs(shellRect.width - svgRect.width) > 1) {
    return false;
  }

  const path =
    svg.querySelector<SVGPathElement>("[data-shell-outline]") ??
    svg.querySelector<SVGPathElement>("path");

  let box = { x: 0, y: 0, width: 0, height: 0 };
  if (path && typeof path.getBBox === "function") {
    try {
      box = path.getBBox();
    } catch {
      /* Todavía sin renderizar; se reintenta en el siguiente frame. */
    }
  }

  const dpr = window.devicePixelRatio || 1;
  const cvScale =
    getComputedStyle(document.documentElement).getPropertyValue("--cv-scale").trim() || "1";

  edgeLines = [];
  sanityLines().forEach(report);
  report(`ventana css: ${window.innerWidth} x ${window.innerHeight}  dpr ${dpr}`);
  report(`--cv-scale: ${cvScale}`);
  report(`.shell: ${r2(shellRect.width)} x ${r2(shellRect.height)}`);
  report(
    `trazado: x ${r2(box.x)}..${r2(box.x + box.width)}  y ${r2(box.y)}..${r2(box.y + box.height)}`,
  );

  /* Lo que de verdad recibió Win32, frente a lo que se dibujó. Sin este
   * par no se puede distinguir un fallo de geometría de uno de escalado. */
  const bounds = lastPolygonBounds();
  if (bounds === null) {
    report("poligono: (todavia no enviado)");
  } else {
    report(
      `poligono: ${bounds.count} pts  x ${r2(bounds.minX)}..${r2(bounds.maxX)}` +
        `  y ${r2(bounds.minY)}..${r2(bounds.maxY)}`,
    );
  }
  report(`lienzo x dpr: ${r2(shellRect.width * dpr)} x ${r2(shellRect.height * dpr)}`);
  paintPanel();

  void Promise.all([windowPhysicalSize(), windowOuterSize(), clientOffset()])
    .then(([inner, outer, offset]) => {
      const dx = inner.width - shellRect.width * dpr;
      const dy = inner.height - shellRect.height * dpr;
      report(`ventana interior: ${inner.width} x ${inner.height}`);
      report(
        `desfase escala: dx ${r2(dx)} dy ${r2(dy)} ` +
          (Math.abs(dx) > 1 || Math.abs(dy) > 1 ? "<- DESCUADRE DE ESCALA" : "(coinciden)"),
      );

      /* El marco. `SetWindowRgn` recorta en coordenadas de VENTANA y el
       * WebView pinta en coordenadas de CLIENTE: si esto no es cero, la
       * region cae corrida respecto a lo pintado aunque todos los demas
       * numeros cuadren entre si. Es el unico candidato que quedaba
       * despues de descartar escala y geometria. */
      report(`ventana exterior: ${outer.width} x ${outer.height}`);
      report(
        `marco: x ${offset.x} y ${offset.y} ` +
          (offset.x !== 0 || offset.y !== 0
            ? "<- LA REGION IBA CORRIDA (ya compensado)"
            : "(sin marco)"),
      );
      paintPanel();
    })
    /* Fuera de Tauri no existe, y ahí no hay región que diagnosticar. */
    .catch(() => {
      report("ventana fisica: (sin Tauri)");
      paintPanel();
    });

  return true;
}

function refresh(): void {
  if (!edgeOn) return;

  /* Se intenta SÍNCRONO primero y solo se reintenta por frame si el SVG
   * todavía no está.
   *
   * No es una optimización: `requestAnimationFrame` no se dispara en una
   * ventana que no está pintando, y entonces el panel se quedaba en
   * blanco justo cuando más falta hace. Es la misma trampa que ya está
   * anotada en `VISUAL.md` §8, llegando por otro sitio. */
  if (measure()) return;
  if (typeof requestAnimationFrame === "undefined") return;

  const tick = () => {
    if (!edgeOn) return;
    if (!measure()) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function setEdge(on: boolean): void {
  if (on === edgeOn) return;
  edgeOn = on;

  if (!on) {
    document.body.style.backgroundColor = "";
    document.documentElement.style.backgroundColor = "";
    edgePanel?.remove();
    edgePanel = null;
    edgeObserver?.disconnect();
    edgeObserver = null;
    return;
  }

  bodyBefore = getComputedStyle(document.body).backgroundColor;
  edgeLines = [];
  edgePanel = makePanel();
  document.body.appendChild(edgePanel);

  /* El informe se arma ANTES de pintar magenta: su primera línea es el
   * color real del fondo, que es la prueba de qué código corre aquí. */
  refresh();

  document.body.style.backgroundColor = EDGE_MAGENTA;
  document.documentElement.style.backgroundColor = EDGE_MAGENTA;

  const shell = document.querySelector(".casing-body");
  if (shell && typeof ResizeObserver !== "undefined") {
    edgeObserver = new ResizeObserver(() => refresh());
    edgeObserver.observe(shell);
  }
}

/**
 * Registra el atajo y, con `?edge=1`, enciende el diagnóstico al arrancar.
 *
 * Se llama siempre desde `main.tsx`: sin pulsar nada no toca un píxel.
 */
export function installEdgeDebug(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  window.addEventListener("keydown", (event) => {
    if (!event.ctrlKey || !event.shiftKey) return;
    if (event.key.toLowerCase() !== "e") return;
    event.preventDefault();
    setEdge(!edgeOn);
  });

  if (isEdgeDebug()) setEdge(true);
}

/* Una tarjeta Sony creíble: rutas de cámara reales, nombres correlativos,
 * tamaños del orden que tiene una foto de 16 Mpx y algún vídeo suelto.
 * Los números salen así para que la franja de estado enseñe cifras que se
 * puedan comparar con la referencia, no ceros. */
const ROOT = "E:\\DCIM\\100MSDCF";

function photo(index: number): MediaItem {
  const name = `DSC0${1200 + index}.JPG`;
  return {
    id: `demo-p-${index}`,
    path: `${ROOT}\\${name}`,
    fileName: name,
    /* Entre 1,8 y 4,2 MB, variando de forma determinista: con un
     * `Math.random()` cada recarga daría totales distintos y no se podrían
     * comparar dos capturas. */
    size: 1_800_000 + ((index * 337_000) % 2_400_000),
    modified: Date.UTC(2011, 6, 14, 10, 5, 0) + index * 61_000,
    kind: "image", rating: 0, turns: 0, imported: false,
  };
}

function video(index: number): MediaItem {
  const name = `MAH0${100 + index}.MP4`;
  return {
    id: `demo-v-${index}`,
    path: `E:\\MP_ROOT\\100ANV01\\${name}`,
    fileName: name,
    size: 48_000_000 + ((index * 7_100_000) % 30_000_000),
    modified: Date.UTC(2011, 6, 14, 11, 30, 0) + index * 900_000,
    kind: "video", rating: 0, turns: 0, imported: false,
  };
}

/* Suficientes para que la cuadrícula virtualizada tenga varias filas y se
 * vea como la referencia, sin tantos que revisar sea lento. */
const ITEMS: MediaItem[] = [
  ...Array.from({ length: 34 }, (_, i) => photo(i)),
  ...Array.from({ length: 5 }, (_, i) => video(i)),
];

/**
 * Siembra los stores como si acabara de terminar un escaneo.
 *
 * Se llama desde `main.tsx` antes de montar, para que la primera pintura
 * ya salga poblada: sembrar después haría parpadear la pantalla vacía y
 * ensuciaría cualquier captura.
 */
export function seedDemo(): void {
  if (!isDemo()) return;
  setStandIn(demoThumb);

  const show = new URLSearchParams(window.location.search).get("show");
  /* Las pantallas de antes de tener nada: `?show=welcome` y `?show=empty`. */
  if (show === "welcome") useUi.getState().setView("welcome");
  if (show === "welcome" || show === "empty") return;
  seedDrive();

  /* `?demo=1&source=1` se queda en la pantalla de origen.
   *
   * Sin esto el panel CAMERA STORAGE no se puede mirar: la siembra normal
   * salta a la biblioteca, y desde la biblioteca no se vuelve al origen.
   * Es el mismo truco que `?copying=1`, y por el mismo motivo — un estado
   * que de otro modo solo existe con hardware delante. */
  if (new URLSearchParams(window.location.search).get("source") === "1") return;

  const library = useLibrary.getState();
  library.startScan("demo-scan", ROOT);
  library.addBatch(ITEMS);
  if (new URLSearchParams(window.location.search).get("marks") === "1") seedMarks();

  /* Dos entradas ilegibles, con sus códigos.
   *
   * El contador de saltados ya se sembraba, pero las entradas no, y sin
   * ellas Tools → Diagnostics sale vacío justo en la pantalla que existe
   * para enseñarlas. Dos códigos distintos a propósito: la lista tiene
   * que leerse bien con más de uno. */
  library.addSkipped({ path: String.raw`E:\DCIM\101MSDCF`, code: "access-denied" });
  library.addSkipped({ path: String.raw`E:\DCIM\100MSDCF\DSC00042.JPG`, code: "unreadable" });

  /* Y la cámara, que normalmente llega por `scan:camera` después del
   * final del escaneo. */
  library.setCameraModel("SONY DSC-H70");
  library.finishScan({
    dirs: 3,
    files: ITEMS.length,
    bytes: ITEMS.reduce((sum, item) => sum + item.size, 0),
    /* Dos ilegibles: la franja de estado tiene que poder enseñar el
     * recuento de saltados, que es una fila que de otro modo nunca se ve
     * al revisar. */
    skipped: 2,
    cancelled: false,
  });

  // Con algo seleccionado: el panel derecho es la mitad de lo que hay que
  // comparar contra la referencia, y vacío no dice nada.
  useSelection.getState().select(ITEMS[0].id);

  /* Directo a la biblioteca. La pantalla de origen ya se puede revisar
   * sin demo; lo que necesita datos es la cuadrícula. */
  const rating = Number(new URLSearchParams(window.location.search).get("rating"));
  if (rating > 0) useUi.getState().setMinRating(rating);
  useUi.getState().setView(show === "summary" ? "summary" : "library");

  seedCopying();
}

/* Una tarjeta enchufada, para poder mirar el panel CAMERA STORAGE.
 *
 * En Chrome no hay Tauri, así que `list_drives` no responde y el panel no
 * se pinta nunca — o sea que la única pantalla nueva de la sesión sería
 * justo la que no se puede revisar. Con esto se ve.
 *
 * Los números son los de una tarjeta de verdad, no redondos: 3,73 GiB es
 * lo que trae una SD de "4 GB", y a dos tercios llena el medidor enseña
 * algo que medir. Un 50 % exacto esconde un error de redondeo.
 */
/** Estrellas, ya importadas y duraciones: lo que se sabe de una tarjeta usada. */
function seedMarks(): void {
  const library = useLibrary.getState();
  library.setRatings(new Map(ITEMS.map(({ id }, index) => [id, index % 4 === 1 ? 5 - (index % 3) : 0])));
  library.markImported(new Set(ITEMS.filter((_, index) => index % 5 === 2).map(({ path }) => path)));
  library.addDetails(ITEMS.map(({ id, kind }, index) => ({
    id, takenAt: `2011-07-${10 + (index % 5)}T10:0${index % 10}:00`, width: 4608, height: 3456,
    camera: index % 7 === 0 ? null : "SONY DSC-H70", duration: kind === "video" ? 40 + index : null,
  })), true);
  library.setTurns(new Map([[ITEMS[1].id, 1], [ITEMS[3].id, 3]]));
}

function seedDrive(): void {
  const total = 4_005_527_552;

  useDrives.getState().setDrives([
    {
      mount: "E:\\",
      /* Sin etiqueta a propósito: es el caso que cae a `SD CARD`, que es
       * lo que el SPEC §27 manda enseñar cuando no se sabe qué cámara es,
       * y el que hay que mirar para comprobar que no queda un hueco. */
      label: null,
      total,
      available: Math.round(total * 0.34),
      removable: true,
      hasDcim: true,
    },
  ]);
}

/* Una copia a medias, con `?demo=1&copying=1`.
 *
 * Es el único estado del programa que no se puede mirar sin provocarlo:
 * para verlo de verdad hay que copiar archivos de verdad, y entonces ya
 * es tarde para arreglar la barra. Se siembra el store directamente, sin
 * pasar por `start`, que hablaría con Rust.
 *
 * Los números no son redondos a propósito: con 40/120 se ve si la barra
 * reparte bien los bloques, y con un tamaño de tres cifras se ve si la
 * lectura baila al crecer — que es justo lo que arregla el `tabular-nums`
 * del pie. */
function seedCopying(): void {
  const params = new URLSearchParams(window.location.search);
  /* `?copying=done` deja la copia terminada, y `?search=…` la búsqueda puesta. */
  const search = params.get("search");
  if (search !== null) useUi.getState().setSearch(search);
  if (params.get("copying") === "done") {
    useImportRun.setState({
      status: "done", done: 24, total: 24, bytes: 71_000_000, reset: () => {},
      summary: { copied: 24, skipped: 0, failed: 0, bytes: 71_000_000, cancelled: false },
    });
    return;
  }
  if (params.get("copying") !== "1") return;

  useImportRun.setState({
    status: "running",
    done: 40,
    total: 120,
    bytes: 128_450_000,
    fraction: 1 / 3,
    failures: [],
    summary: null,
    error: null,
  });
  useUi.getState().setView("import");
}

/**
 * Una miniatura de mentira, como `data:` URI.
 *
 * `cvthumb://` no existe fuera de Tauri, así que en Chrome las celdas
 * saldrían todas rotas y no se podría juzgar ni la cuadrícula ni el panel.
 * Son degradados, no fotos: lo que se revisa aquí es la geometría de la
 * celda y la densidad de la rejilla, no el contenido.
 */
export function demoThumb(seed: string): string {
  /* Tono derivado del id, estable entre recargas para que dos capturas
   * del mismo estado sean comparables. */
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  const hue = Math.abs(hash) % 360;

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="hsl(${hue} 45% 62%)"/>` +
    `<stop offset="1" stop-color="hsl(${(hue + 40) % 360} 40% 28%)"/>` +
    `</linearGradient></defs>` +
    `<rect width="64" height="64" fill="url(#g)"/></svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

