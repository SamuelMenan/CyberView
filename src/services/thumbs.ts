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

/** El rango que Rust acepta, en píxeles. Su espejo. */
export const MIN_THUMB = 64;
export const MAX_THUMB = 2048;

/** Los tres pasos del toolbar, en unidades de diseño. */
export const THUMB_STEPS = [128, 192, 256] as const;

export type ThumbStep = (typeof THUMB_STEPS)[number];

/* La base de la rejilla: `--cv-u` vale `1rem / 11`, y el `font-size` de
 * la raíz es `11px * --cv-scale`. Así que una unidad de diseño en
 * píxeles CSS es el tamaño de fuente de la raíz partido por 11.
 *
 * Se mide en vez de codificarlo porque `--cv-scale` cambia: "texto
 * grande" en Settings lo multiplica, y entonces la celda crece sin que
 * nadie toque este archivo. Leer la variable CSS directamente no vale —
 * `getComputedStyle` devuelve `calc(1rem / 11)` sin resolver. */
function designUnitInPixels(): number {
  if (typeof document === "undefined") return 1;
  const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(rootFontSize) && rootFontSize > 0 ? rootFontSize / 11 : 1;
}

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
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const exact = Math.ceil(step * designUnitInPixels() * dpr);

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
  const encoded = encodeURIComponent(path);
  return IS_WINDOWS
    ? `http://cvthumb.localhost/${size}/${encoded}`
    : `cvthumb://localhost/${size}/${encoded}`;
}
