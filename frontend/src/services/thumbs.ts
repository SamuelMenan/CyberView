/* La URL de una miniatura.
 *
 * No hay `invoke()` aquí y es el punto entero: `PLAN.md` §2.1 saca las
 * miniaturas del IPC. Lo que se devuelve va directo al `src` de un
 * `<img>`, y a partir de ahí es WebView2 quien decodifica fuera del hilo
 * principal, cachea en memoria y **cancela la petición solo** cuando el
 * `<img>` se desmonta al hacer scroll.
 *
 * Vive en `services/` porque es la forma del contrato con Rust, igual que
 * un comando. Que el transporte sea una URL y no un `invoke` no cambia de
 * qué lado está la frontera.
 */

import { designUnitPx } from "../utils/metrics";
import { withRevision } from "./revision";
import { standInFor } from "./standIn";

/** El rango que Rust acepta, en píxeles. Su espejo. */
export const MIN_THUMB = 64;
export const MAX_THUMB = 2048;

/** Los tres pasos del toolbar, en unidades de diseño. */
export const THUMB_STEPS = [128, 192, 256] as const;

export type ThumbStep = (typeof THUMB_STEPS)[number];

/**
 * De unidades de diseño a los píxeles **exactos** que se van a pintar.
 *
 * Multiplica por la escala del chasis y por la densidad de la pantalla:
 * una celda de 256du con `--cv-scale: 1.75` mide 448px, y en un monitor
 * al 150 % son 672 píxeles físicos.
 *
 * Devuelve el número exacto y no un paso de una lista, para que la
 * correspondencia sea 1:1 y el navegador no tenga que reescalar. Un
 * reescalado del 14 % ya ablanda lo suficiente como para notarse.
 */
export function pixelsFor(step: ThumbStep): number {
  return pixelsForUnits(step);
}

/**
 * Lo mismo para una medida que no es un paso de la cuadrícula.
 *
 * Existe para el fotograma fijo del visor, que ocupa el escenario entero
 * y no una celda. `pixelsFor` se queda con el tipo cerrado —128, 192 o
 * 256— porque ahí el paso sale de una preferencia que se guarda y tener
 * el tipo abierto invitaría a colar un número cualquiera desde la
 * interfaz; aquí la medida es una constante del código.
 */
export function pixelsForUnits(units: number): number {
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const exact = Math.ceil(units * designUnitPx() * dpr);

  return Math.min(Math.max(exact, MIN_THUMB), MAX_THUMB);
}

/* En Windows los esquemas propios NO se sirven como `cvthumb://`.
 * WebView2 no los atiende: Tauri los expone en `http://cvthumb.localhost`
 * y así es como hay que pedirlos. Es exactamente lo que hace
 * `convertFileSrc` en el runtime de Tauri:
 *
 *   os === "windows" ? `http://${p}.localhost/${x}` : `${p}://localhost/${x}`
 *
 * No se usa `convertFileSrc` directamente porque codifica la ruta entera
 * como un solo segmento, y aquí hacen falta dos: tamaño y ruta.
 *
 * CyberView solo apunta a Windows, pero la otra rama se deja escrita: es
 * una línea y evita que esto falle en silencio si algún día se prueba
 * fuera. */
const IS_WINDOWS =
  typeof navigator !== "undefined" && navigator.userAgent.includes("Windows");

/**
 * `http://cvthumb.localhost/<tamaño>/<ruta percent-encoded>` en Windows.
 *
 * La ruta se codifica con `encodeURIComponent` y no con `encodeURI`: las
 * rutas de Windows van llenas de `\` y `:`, y `encodeURI` los deja pasar
 * tal cual, con lo que la URL se parte por donde no debe.
 */
export function thumbUrl(path: string, size: number): string {
  const standIn = standInFor(path);
  if (standIn !== null) return standIn;

  const encoded = encodeURIComponent(path);
  return withRevision(IS_WINDOWS
    ? `http://cvthumb.localhost/${size}/${encoded}`
    : `cvthumb://localhost/${size}/${encoded}`);
}

/**
 * La vista previa que la cámara dejó dentro del archivo.
 *
 * Es la **primera pasada** de la cuadrícula. Rust lee solo la cabecera del
 * JPEG —128 KB de seis megas— y saca el recuadro de 160×120 del EXIF,
 * sin decodificar la imagen principal: 0,7 ms medidos contra los 64 de
 * una miniatura de verdad.
 *
 * Sale borrosa en una celda de 256 y es lo que se pretende: lo que tapa no
 * es una miniatura mejor, es el hueco. La definitiva se pide a la vez y se
 * dibuja encima en cuanto llega.
 *
 * Responde 404 cuando el archivo no lleva vista previa —un PNG, un vídeo,
 * una cámara que no la escribe— y entonces la celda simplemente espera.
 */
export function previewUrl(path: string, size: number): string {
  const standIn = standInFor(path);
  if (standIn !== null) return standIn;

  const encoded = encodeURIComponent(path);
  return withRevision(IS_WINDOWS
    ? `http://cvthumb.localhost/preview/whole/${size}/${encoded}`
    : `cvthumb://localhost/preview/whole/${size}/${encoded}`);
}

/**
 * La misma miniatura pero **entera**, sin el recorte cuadrado.
 *
 * La cuadrícula dibuja cuadrados, así que su miniatura viene recortada al
 * centro: es lo que va a pasar de todas formas y hacerlo en Rust ahorra
 * los píxeles que no se ven. El visor no dibuja cuadrados, y ahí ese
 * recorte se lleva por delante casi la mitad del ancho de un 16:9 — que
 * es justo lo que se vio al enseñar el fotograma de un vídeo que WebView2
 * no puede decodificar.
 *
 * El segmento `whole` lo entiende `media/protocol/thumbs.rs`, y la forma entra
 * en la clave de caché: las dos versiones conviven sin pisarse.
 */
export function wholeThumbUrl(path: string, size: number): string {
  const standIn = standInFor(path);
  if (standIn !== null) return standIn;

  const encoded = encodeURIComponent(path);
  return withRevision(IS_WINDOWS
    ? `http://cvthumb.localhost/whole/${size}/${encoded}`
    : `cvthumb://localhost/whole/${size}/${encoded}`);
}

/**
 * La copia mediana que muchas cámaras dejan dentro de la foto: 1440×1080 y
 * nueve veces menos que leer. Se ve nítida mientras llega la de verdad, y
 * nunca se queda: lo que hay en pantalla al final sale siempre de la original.
 *
 * Con `MAX_THUMB` llega tal cual está en el archivo, que es lo del visor.
 * Responde 204 si no hay copia o si la miniatura definitiva ya está hecha.
 */
export function copyUrl(path: string, size: number): string {
  const standIn = standInFor(path);
  if (standIn !== null) return standIn;

  const encoded = encodeURIComponent(path);
  return withRevision(IS_WINDOWS
    ? `http://cvthumb.localhost/copy/whole/${size}/${encoded}`
    : `cvthumb://localhost/copy/whole/${size}/${encoded}`);
}
