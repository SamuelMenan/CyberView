/* Lo que se hace con un archivo suelto: copiarlo, enseñarlo en el
 * Explorador, puntuarlo. Ninguna de estas órdenes escribe en el original. */

import { invoke } from "@tauri-apps/api/core";

import type { Histogram } from "../types/metadata";
import { toCvError } from "./errors";

async function human<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (rejection) {
    throw toCvError(rejection);
  }
}

/** Al portapapeles: los archivos y, si es una foto sola, también su imagen. */
export const copyFiles = (paths: string[]): Promise<void> => human(invoke<void>("copy_files", { paths }));

export const copyText = (text: string): Promise<void> => human(navigator.clipboard.writeText(text));

export const showInFolder = (path: string): Promise<void> => human(invoke<void>("show_in_folder", { path }));

export const openExternally = (path: string): Promise<void> => human(invoke<void>("open_externally", { path }));

export const showProperties = (path: string): Promise<void> => human(invoke<void>("show_properties", { path }));

/** Guarda el fotograma del segundo `at` en Imágenes y dice dónde quedó. */
export const saveSnapshot = (path: string, at: number): Promise<string> =>
  human(invoke<string>("save_snapshot", { path, at }));

export const readHistogram = (path: string): Promise<Histogram> => human(invoke<Histogram>("read_histogram", { path }));

/** Los archivos con los que se abrió el programa («Abrir con»). */
export const launchPaths = (): Promise<string[]> => human(invoke<string[]>("launch_paths"));

/** Gira `by` cuartos más a la derecha. Solo cómo se ve: el archivo no cambia. */
export const turnFiles = (paths: string[], by: number): Promise<void> => human(invoke<void>("turn_files", { paths, by }));

export const rateFiles = (paths: string[], rating: number): Promise<void> =>
  human(invoke<void>("rate_files", { paths, rating }));
