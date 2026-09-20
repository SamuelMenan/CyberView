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

/** Los tamaños que Rust acepta, **en píxeles reales**. Su espejo. */
export const THUMB_SIZES = [128, 192, 256, 384, 512, 768, 1024] as const;

export type ThumbSize = (typeof THUMB_SIZES)[number];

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
 * De unidades de diseño a los píxeles que hay que pedir.
 *
 * Multiplica por la escala del chasis **y** por la densidad de la
 * pantalla: una celda de 256du con `--cv-scale: 1.75` en un monitor al
 * 150 % ocupa 672 píxeles físicos, y servirle una miniatura de 256 se ve
 * exactamente como se veía — borrosa.
 *
 * Redondea hacia arriba al siguiente paso permitido. Nunca hacia abajo:
 * quedarse corto es el defecto que esto viene a arreglar.
 */
export function pixelsFor(step: ThumbStep): ThumbSize {
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const needed = Math.ceil(step * designUnitInPixels() * dpr);

  return THUMB_SIZES.find((size) => size >= needed) ?? THUMB_SIZES[THUMB_SIZES.length - 1];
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
 * fuera. La detección va contra el user agent porque es lo único
 * disponible de forma síncrona, y `thumbUrl` se llama una vez por celda
 * durante el render. */
const IS_WINDOWS =
  typeof navigator !== "undefined" && navigator.userAgent.includes("Windows");

/**
 * `http://cvthumb.localhost/<tamaño>/<ruta percent-encoded>` en Windows.
 *
 * La ruta se codifica con `encodeURIComponent` y no con `encodeURI`: las
 * rutas de Windows van llenas de `\` y `:`, y `encodeURI` los deja pasar
 * tal cual, con lo que la URL se parte por donde no debe.
 */
export function thumbUrl(path: string, size: ThumbSize): string {
  const encoded = encodeURIComponent(path);
  return IS_WINDOWS
    ? `http://cvthumb.localhost/${size}/${encoded}`
    : `cvthumb://localhost/${size}/${encoded}`;
}
