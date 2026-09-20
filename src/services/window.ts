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

import { getCurrentWindow } from "@tauri-apps/api/window";
import type { UnlistenFn } from "@tauri-apps/api/event";

export async function minimizeWindow(): Promise<void> {
  await getCurrentWindow().minimize();
}

export async function closeWindow(): Promise<void> {
  await getCurrentWindow().close();
}

/**
 * Maximizar y restaurar, que es lo que hace un doble clic en la banda
 * superior. No hay botón propio: la referencia no lo tiene.
 */
export async function toggleMaximizeWindow(): Promise<void> {
  await getCurrentWindow().toggleMaximize();
}

/** Si la ventana está maximizada. Es lo que decide el modo. */
export async function isWindowMaximized(): Promise<boolean> {
  return getCurrentWindow().isMaximized();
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
