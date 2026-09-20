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

/** Los tres pasos del toolbar. El espejo de `THUMB_SIZES` en Rust. */
export const THUMB_SIZES = [128, 192, 256] as const;

export type ThumbSize = (typeof THUMB_SIZES)[number];

/**
 * `cvthumb://local/<tamaño>/<ruta percent-encoded>`.
 *
 * La ruta se codifica entera con `encodeURIComponent` y no con
 * `encodeURI`: las rutas de Windows van llenas de `\` y `:`, y `encodeURI`
 * los deja pasar tal cual, con lo que la URL se parte por donde no debe.
 */
export function thumbUrl(path: string, size: ThumbSize): string {
  return `cvthumb://local/${size}/${encodeURIComponent(path)}`;
}
