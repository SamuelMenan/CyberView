/* La URL del archivo ORIGINAL.
 *
 * Hermana de `thumbs.ts` y por el mismo motivo: `PLAN.md` §2.1 saca los
 * originales del IPC. Lo que se devuelve va directo al `src` de un `<img>`
 * o de un `<video>`, y a partir de ahí WebView2 hace lo que ya sabe —
 * decodificar fuera del hilo principal, cachear, y en un vídeo **pedir
 * solo el trozo que va a reproducir**, que es lo que permite buscar en la
 * barra de tiempo sin descargar 800 MB.
 *
 * Una foto por IPC ya sería mala idea; un vídeo es directamente
 * imposible: no se puede buscar dentro de un array que primero hay que
 * copiar entero al otro lado.
 */

import { invoke } from "@tauri-apps/api/core";

import { demoThumb, isDemo } from "../dev/fixture";
import { toCvError } from "./errors";

/* Misma bifurcación que en `thumbs.ts`, y por la misma razón: en Windows
 * WebView2 no atiende esquemas propios, y Tauri los expone en
 * `http://<esquema>.localhost`. Pedirlos como `cvmedia://` dejaría el
 * visor en negro sin un solo error visible. */
const IS_WINDOWS =
  typeof navigator !== "undefined" && navigator.userAgent.includes("Windows");

/**
 * `http://cvmedia.localhost/<ruta percent-encoded>` en Windows.
 *
 * `encodeURIComponent` y no `encodeURI`: las rutas de Windows van llenas
 * de `\` y `:`, y `encodeURI` los deja pasar tal cual, con lo que la URL
 * se parte por donde no debe.
 */
export function originalUrl(path: string): string {
  /* En demo no hay Tauri y nadie atiende el esquema, así que el visor
   * saldría en negro. El degradado del fixture no es la foto, pero sí
   * deja juzgar el encuadre, el panel y los controles, que es lo que se
   * revisa en Chrome. */
  if (isDemo()) return demoThumb(path);

  const encoded = encodeURIComponent(path);
  return IS_WINDOWS
    ? `http://cvmedia.localhost/${encoded}`
    : `cvmedia://localhost/${encoded}`;
}

/**
 * Abre el archivo con el programa que Windows tenga puesto para él.
 *
 * # Por qué existe, si esto no es un explorador de archivos
 *
 * Porque hay vídeos que el programa **no puede** enseñar: WebView2 abre el
 * contenedor, reproduce el audio y no sabe decodificar la imagen (ver
 * `media/shell_thumb.rs`). En ese caso el visor enseña el fotograma que
 * saca Windows y avisa de lo que pasa — pero el usuario quería ver el
 * vídeo, y Windows sí puede.
 *
 * `CLAUDE.md` dice que esto no es un explorador de archivos, y sigue sin
 * serlo: no hay "abrir con", ni menú contextual, ni revelar en carpeta.
 * Es un solo botón que sale **solo** cuando el visor ya ha dicho que no
 * puede, y hace lo único que queda por hacer.
 *
 * Lee, no escribe: la invariante de la tarjeta no la toca ni de lejos.
 */
export async function openInSystemPlayer(path: string): Promise<void> {
  try {
    await invoke("open_in_system_player", { path });
  } catch (rejection) {
    throw toCvError(rejection);
  }
}
