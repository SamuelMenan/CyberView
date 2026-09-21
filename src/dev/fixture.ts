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
 * `?copying=1`, que deja una importación a medias, y con `?edge=1`,
 * que pinta body de magenta y saca por consola las métricas del canto.
 */

import { lastPolygonBounds } from "../services/shape";
import { windowPhysicalSize } from "../services/window";
import { useImportRun } from "../store/importRun";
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

/**
 * Modo de diagnóstico de cantos (?edge=1).
 *
 * Pinta el fondo de magenta (#ff00ff) para que cualquier píxel expuesto
 * que la región conserve y el SVG no pinte sea inmediatamente identificable.
 * Además, saca por consola las métricas de la ventana, el escalado, el tamaño
 * real de .shell y los extremos del trazado de la silueta.
 */
export function applyEdgeDebug(): void {
  if (!isEdgeDebug()) return;

  if (typeof document !== "undefined") {
    /* ANTES de pintar de magenta: el color que tenia `body` de verdad.
     *
     * Es la prueba de que la ventana esta corriendo el codigo actual y no
     * uno anterior, y hace falta porque ya nos paso: una captura del
     * canto medida a mano dio `#F4F7FC`, que es el `--cv-face` que `body`
     * tenia ANTES del arreglo. Esa captura no probaba que el arreglo
     * fallara, probaba que esa ventana no lo tenia. Una captura sin este
     * dato no vale como prueba de nada. */
    reportBuildSanity();

    document.body.style.backgroundColor = "#ff00ff";
    if (document.documentElement) {
      document.documentElement.style.backgroundColor = "#ff00ff";
    }
  }

  if (typeof window === "undefined") return;

  let loggedOnce = false;

  const measureAndLog = () => {
    const shell = document.querySelector(".shell") as HTMLElement | null;
    const svg = document.querySelector(".shell-frame") as SVGSVGElement | null;
    if (!shell || !svg) return false;

    const shellRect = shell.getBoundingClientRect();
    const svgRect = svg.getBoundingClientRect();

    // VISUAL.md §8: svg.width === shell.width antes de creerse una medida
    if (shellRect.width === 0 || Math.abs(shellRect.width - svgRect.width) > 1) {
      return false;
    }

    const path =
      (svg.querySelector("[data-shell-outline]") as SVGPathElement | null) ??
      (svg.querySelector("path[stroke]") as SVGPathElement | null) ??
      (svg.querySelector("path") as SVGPathElement | null);

    let minX = 0;
    let maxX = 0;
    let minY = 0;
    let maxY = 0;

    if (path && typeof path.getBBox === "function") {
      try {
        const bbox = path.getBBox();
        minX = bbox.x;
        minY = bbox.y;
        maxX = bbox.x + bbox.width;
        maxY = bbox.y + bbox.height;
      } catch {
        // En caso de que el SVG no esté renderizado todavía
      }
    }

    const cvScale =
      getComputedStyle(document.documentElement).getPropertyValue("--cv-scale").trim() ||
      getComputedStyle(document.body).getPropertyValue("--cv-scale").trim() ||
      "1";

    console.log("[edge] innerWidth:", window.innerWidth, "innerHeight:", window.innerHeight);
    console.log("[edge] devicePixelRatio:", window.devicePixelRatio);
    console.log("[edge] --cv-scale:", cvScale);
    /* Todo aplanado a texto a proposito: esto se lee en una CAPTURA de la
     * consola, y un objeto colapsado ahi pone "Object" y no dice nada. */
    const r2 = (v: number) => Math.round(v * 100) / 100;
    console.log(`[edge] .shell: ${r2(shellRect.width)} x ${r2(shellRect.height)}`);
    console.log(
      `[edge] trazado: x ${r2(minX)}..${r2(maxX)}  y ${r2(minY)}..${r2(maxY)}`,
    );

    /* Lo que de verdad recibio Win32, contra lo que se dibujo.
     *
     * Hasta ahora se comparaba el trazado contra lo que se VE, y eso no
     * distingue un fallo de geometria de uno de escalado. Estos tres
     * numeros juntos si: si el poligono empieza en 0 y el ancho fisico de
     * la ventana no es el del lienzo por el dpr, el recorte y el dibujo
     * estan en escalas distintas. */
    /* Aqui y no en `reportBuildSanity`: aquello corre en `main.tsx` antes
     * de montar React, cuando `.shell-frame` todavia no existe y la
     * comprobacion diria "ausente" siempre. */
    console.log(
      "[edge] trazo interior:",
      svg.querySelector('path[stroke-width="2"]') !== null
        ? "presente (al dia)"
        : "AUSENTE <- VENTANA VIEJA",
    );

    const bounds = lastPolygonBounds();
    if (bounds !== null) {
      const dpr = window.devicePixelRatio || 1;
      console.log(
        `[edge] poligono: ${bounds.count} pts  x ${r2(bounds.minX)}..${r2(bounds.maxX)}` +
          `  y ${r2(bounds.minY)}..${r2(bounds.maxY)}`,
      );
      console.log(
        `[edge] lienzo x dpr: ${r2(shellRect.width * dpr)} x ${r2(shellRect.height * dpr)}`,
      );

      void windowPhysicalSize()
        .then((size) => {
          const dx = size.width - shellRect.width * dpr;
          const dy = size.height - shellRect.height * dpr;
          console.log(`[edge] ventana fisica: ${size.width} x ${size.height}`);
          console.log(
            `[edge] desfase ventana-lienzo: dx ${r2(dx)}  dy ${r2(dy)}  ` +
              (Math.abs(dx) > 1 || Math.abs(dy) > 1
                ? "<- DESCUADRE: recorte y dibujo en escalas distintas"
                : "(coinciden)"),
          );
        })
        /* Fuera de Tauri no existe, y ahi no hay region que diagnosticar. */
        .catch(() => {});
    }

    return true;
  };

  const schedule = () => {
    requestAnimationFrame(() => {
      if (!measureAndLog()) {
        schedule();
      } else if (!loggedOnce) {
        loggedOnce = true;
        const shell = document.querySelector(".shell");
        if (shell && typeof ResizeObserver !== "undefined") {
          const ro = new ResizeObserver(() => {
            requestAnimationFrame(measureAndLog);
          });
          ro.observe(shell);
        }
      }
    });
  };

  if (typeof requestAnimationFrame === "undefined") return;

  schedule();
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
    kind: "image",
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
    kind: "video",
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

  const library = useLibrary.getState();
  library.startScan("demo-scan", ROOT);
  library.addBatch(ITEMS);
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
  useUi.getState().setView("library");

  seedCopying();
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
  if (params.get("copying") !== "1") return;

  useImportRun.setState({
    status: "running",
    done: 40,
    total: 120,
    bytes: 128_450_000,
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

/* Las tres cosas que tienen que ser ciertas para que el arreglo del canto
 * este vivo en ESTA ventana. Se sacan antes de tocar nada.
 *
 * No es telemetria ni adorno: cuatro intentos de arreglo se juzgaron
 * sobre capturas que no se sabia de que compilacion eran. */
function reportBuildSanity(): void {
  const body = getComputedStyle(document.body).backgroundColor;
  const stale = body === "rgb(239, 244, 251)";

  console.log(
    "[edge] fondo de body:",
    body,
    stale
      ? "<- VENTANA VIEJA: es --cv-face, el fondo de antes del arreglo"
      : "(sustrato oscuro, al dia)",
  );
}
