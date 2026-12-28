/* Los controles de la ventana.
 *
 * Van en `services/` por la misma regla que todo lo demás: es la única
 * capa que habla con Tauri. Que aquí el puente sea la API de ventana y
 * no un comando nuestro no cambia de qué lado está la frontera — un
 * componente que importe `@tauri-apps/api/window` es un bug igual.
 *
 * La ventana no tiene marco de sistema (`decorations: false`), así que
 * minimizar y cerrar **solo existen si los ponemos nosotros**. No hay una
 * barra de título de reserva por debajo.
 */

import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow, LogicalSize, ProgressBarStatus } from "@tauri-apps/api/window";
import type { UnlistenFn } from "@tauri-apps/api/event";

export async function minimizeWindow(): Promise<void> {
  await getCurrentWindow().minimize();
}

export async function closeWindow(): Promise<void> {
  await getCurrentWindow().close();
}

/** El avance sobre el icono de la barra de tareas; `null` lo quita. */
export async function setTaskbarProgress(percent: number | null): Promise<void> {
  await getCurrentWindow().setProgressBar(percent === null
    ? { status: ProgressBarStatus.None }
    : { status: ProgressBarStatus.Normal, progress: percent });
}

/** Si la ventana está maximizada. Es lo que decide el modo. */
export async function isWindowMaximized(): Promise<boolean> {
  return getCurrentWindow().isMaximized();
}

/** Minimizada, Windows deja de decir que estaba maximizada. */
export async function isWindowMinimized(): Promise<boolean> {
  return getCurrentWindow().isMinimized();
}

/** Tapa la ventana con su propia foto antes de cambiar de modo. */
export async function concealWindow(): Promise<void> {
  const animate = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  await invoke("conceal_window", { animate });
}

/** Ya está colocada: que la foto se mueva hasta su sitio nuevo. Si no estaba tapada, no hace nada. */
export async function revealWindow(): Promise<void> {
  await invoke("reveal_window");
}

/**
 * Avisa cuando la ventana cambia de tamaño.
 *
 * Se escucha el redimensionado y no un evento de "maximizado" porque no
 * existe: maximizar ES un redimensionado, y arrastrar el borde hasta
 * ocupar la pantalla también debe contar.
 */
export async function onWindowResized(handler: () => void): Promise<UnlistenFn> {
  return getCurrentWindow().onResized(handler);
}

/**
 * Fija el tamaño de la ventana al del chasis y **la bloquea**.
 *
 * El modo mínimo es una skin: no se redimensiona mientras se usa. Y eso
 * no es capricho — el chasis está medido en unidades de diseño y su
 * silueta solo es correcta a su proporción; estirarla deforma el platillo
 * y el saliente. Bloquear el tamaño quita el problema de raíz en vez de
 * pelearse con él.
 */
export async function lockToChassis(width: number, height: number): Promise<void> {
  const win = getCurrentWindow();
  await win.setSize(new LogicalSize(width, height));
  await win.setResizable(false);
}

/**
 * Enseña la ventana, que nace oculta.
 *
 * `tauri.conf.json` la crea con `visible: false` para que nadie vea el
 * paso intermedio: entre que se crea con el tamaño del archivo y que
 * `startup.ts` la ajusta a la escala de este monitor, el aparato está
 * pintado más grande que su ventana.
 *
 * Quien la llame tiene que llamarla PASE LO QUE PASE. Una ventana que no
 * aparece es peor que una ventana fea: parece que el programa no arranca.
 */
export async function showWindow(): Promise<void> {
  await getCurrentWindow().show();
}

/** A tamaño completo la ventana vuelve a ser una caja redimensionable. */
export async function unlockSize(): Promise<void> {
  await getCurrentWindow().setResizable(true);
}

/** Lleva la ventana a tamaño completo. */
export async function maximizeWindow(): Promise<void> {
  const win = getCurrentWindow();
  /* Redimensionable primero: maximizar una ventana bloqueada no hace
   * nada en Windows, y el fallo es mudo. */
  await win.setResizable(true);
  await win.maximize();
}

/**
 * El tamano del area cliente en pixeles FISICOS.
 *
 * `innerWidth` de la pagina va en pixeles CSS, y la region se manda en
 * fisicos, asi que la conversion es `css * devicePixelRatio`. Si ese
 * producto no coincide con lo que devuelve esto, el recorte y el dibujo
 * estan en escalas distintas — que es una de las dos explicaciones que
 * quedan para el canto, y la unica forma de descartarla es mirarlo.
 *
 * `allow-inner-size` ya viene en `core:window:default`, asi que esto no
 * toca capabilities ni obliga a recompilar.
 */
export async function windowPhysicalSize(): Promise<{ width: number; height: number }> {
  const size = await getCurrentWindow().innerSize();
  return { width: size.width, height: size.height };
}

/**
 * Dónde empieza el área cliente DENTRO de la ventana, en píxeles físicos.
 *
 * `SetWindowRgn` recorta en coordenadas de **ventana**; el WebView pinta en
 * coordenadas de **cliente**. Si Windows deja un marco —y lo puede dejar
 * aunque `decorations` sea `false`— los dos sistemas no coinciden, y la
 * región queda desplazada respecto a lo pintado. Restando las dos
 * posiciones sale el desplazamiento exacto, y sumándoselo a cada vértice
 * el recorte vuelve a caer donde se dibuja.
 *
 * Sin marco da `{0, 0}` y no cambia nada. Si algo falla, también: quedarse
 * como estaba es mejor que recortar peor.
 */
export async function clientOffset(): Promise<{ x: number; y: number }> {
  try {
    const win = getCurrentWindow();
    const [outer, inner] = await Promise.all([win.outerPosition(), win.innerPosition()]);
    return { x: inner.x - outer.x, y: inner.y - outer.y };
  } catch {
    return { x: 0, y: 0 };
  }
}

/**
 * El tamaño EXTERIOR de la ventana, en píxeles físicos.
 *
 * Junto a `windowPhysicalSize` (que es el interior) dice cuánto marco hay.
 * Solo lo usa el diagnóstico del canto.
 */
export async function windowOuterSize(): Promise<{ width: number; height: number }> {
  const size = await getCurrentWindow().outerSize();
  return { width: size.width, height: size.height };
}

/** Y de vuelta a la skin. */
export async function restoreWindow(): Promise<void> {
  await getCurrentWindow().unmaximize();
}

/**
 * Pantalla completa de VENTANA, la de verdad: sin barra de tareas y sin
 * nada del sistema por encima. `SPEC.md` §13 la pide en el reproductor.
 *
 * # Por qué se suelta el candado antes
 *
 * A tamaño mínimo la ventana está fijada al chasis y con `resizable` en
 * falso (ver `lockToChassis`), y en Windows una ventana bloqueada ignora
 * las órdenes de tamaño **sin dar error** — el mismo fallo mudo que ya
 * obligó a poner `setResizable(true)` dentro de `maximizeWindow`. Al
 * salir no hace falta deshacerlo aquí: el redimensionado hace que
 * `store/window.ts`, vuelva a fijar el chasis.
 *
 * # Permiso
 *
 * `core:window:allow-set-fullscreen` **no** viene en `core:window:default`
 * —a diferencia de posición y tamaño—, así que está añadido a mano en
 * `capabilities/default.json`. Las capabilities se compilan dentro del
 * binario: una compilación anterior a ese cambio rechaza estas llamadas.
 */
export async function setWindowFullscreen(on: boolean): Promise<void> {
  const win = getCurrentWindow();
  if (on) await win.setResizable(true);
  await win.setFullscreen(on);
}

/** Encima de las demás ventanas. */
export async function keepOnTop(on: boolean): Promise<void> {
  await getCurrentWindow().setAlwaysOnTop(on);
}
