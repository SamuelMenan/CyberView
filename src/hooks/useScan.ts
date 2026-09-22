/* El pegamento entre `services/` y `store/`.
 *
 * La vista no debe saber que el escaneo llega por eventos, ni que hay
 * que darse de baja de cinco oyentes. Pide "escanea esta carpeta" y el
 * store se llena solo.
 *
 * Aquí tampoco hay `invoke()`: se llama a `services/`, que es quien lo
 * tiene.
 */

import { useCallback, useEffect, useRef } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";

import { chooseFolder } from "../services/dialog";
import { cancelScan, openPaths, scanFolder, subscribeToScan } from "../services/scan";
import { useLibrary } from "../store/library";
import type { CvErrorPayload } from "../types/ipc";

interface UseScan {
  /** Escanea una ruta concreta. El punto de entrada único. */
  openSource: (path: string) => Promise<void>;
  /** Escanea lo soltado sobre la ventana: carpetas, archivos o ambos. */
  openDropped: (paths: string[]) => Promise<void>;
  /** Abre el selector y escanea lo elegido. */
  pickAndScan: () => Promise<void>;
  /** Corta el escaneo vivo, si lo hay. */
  cancel: () => Promise<void>;
}

export function useScan(onError: (error: CvErrorPayload) => void): UseScan {
  /* El `unlisten` del escaneo en curso. En una ref y no en estado
   * porque cambiarlo no tiene que repintar nada. */
  const unlisten = useRef<UnlistenFn | null>(null);

  const stopListening = useCallback(() => {
    unlisten.current?.();
    unlisten.current = null;
  }, []);

  /* Si el componente se desmonta a media carga, los oyentes se quedarían
   * vivos escribiendo en un store que ya nadie mira. */
  useEffect(() => stopListening, [stopListening]);

  /* El único punto de entrada, como pide `PLAN.md` §6.
   *
   * Lo comparten el botón de elegir carpeta, el OPEN de la tarjeta
   * detectada y lo que se suelte sobre la ventana. Tres gestos distintos
   * que significan lo mismo: "mira aquí". Tenerlo tres veces serían tres
   * sitios donde arreglar el mismo fallo.
   *
   * `start` recibe QUÉ se le pide a Rust y `label` qué ruta enseñar
   * mientras tanto, porque eso es lo único que cambia entre abrir una
   * carpeta y abrir seis archivos sueltos. */
  const start = useCallback(
    async (begin: () => Promise<string>, label: string) => {
      /* Cortar el escaneo vivo, si lo hay, ANTES de arrancar otro.
       *
       * `startScan` vacía la lista, pero el recorrido anterior sigue en
       * marcha en Rust y sus lotes seguirían llegando: la cuadrícula
       * acabaría con archivos de las dos carpetas mezclados. No se nota
       * eligiendo carpeta —el diálogo tarda más que cualquier escaneo
       * pequeño— y se nota en cuanto se puede soltar algo encima con una
       * tarjeta a medio leer.
       *
       * El fallo al cancelar se traga: significa que ya había terminado. */
      const live = useLibrary.getState().scanId;
      if (live !== null) await cancelScan(live).catch(() => false);

      stopListening();

      /* Escuchar ANTES de arrancar. El comando lanza el recorrido y
       * luego devuelve el id, así que suscribirse después llega tarde: una
       * carpeta pequeña termina antes de que los oyentes existan y la
       * pantalla se queda en SCANNING para siempre. */
      const subscription = await subscribeToScan({
        onBatch: ({ items }) => useLibrary.getState().addBatch(items),
        onProgress: ({ dirs, files, bytes }) =>
          useLibrary.getState().setProgress({ dirs, files, bytes }),
        onError: ({ path, code }) => useLibrary.getState().addSkipped({ path, code }),
        onFinished: ({ totals }) => useLibrary.getState().finishScan(totals),

        /* `scan:camera` es el ÚLTIMO evento del escaneo, no `finished`:
         * Rust lo emite justo después, cuando ya ha leído las cabeceras
         * EXIF de la muestra. Así que la baja va aquí.
         *
         * Estaba en `onFinished`, y dejarla ahí habría cerrado los
         * oyentes un instante antes de que llegara este: el modelo de
         * cámara no habría aparecido nunca, y el fallo sería mudo —una
         * tarjeta que dice `SD CARD` teniendo EXIF de sobra.
         *
         * Si por lo que fuera no llegara, los oyentes no se quedan
         * sueltos: `start` llama a `stopListening` antes de suscribirse
         * otra vez, y mientras tanto filtran por `scanId`. */
        onCamera: ({ model }) => {
          useLibrary.getState().setCameraModel(model);
          stopListening();
        },
      });
      unlisten.current = subscription.unlisten;

      let scanId: string;
      try {
        scanId = await begin();
      } catch (error) {
        /* Si arrancar falla no hay escaneo al que atarse, y unos oyentes
         * sin dueño se quedarían guardando eventos ajenos para siempre. */
        stopListening();
        onError(error as CvErrorPayload);
        return;
      }

      useLibrary.getState().startScan(scanId, label);
      subscription.attach(scanId);
    },
    [onError, stopListening],
  );

  const openSource = useCallback(
    (folder: string) => start(() => scanFolder(folder), folder),
    [start],
  );

  /* Lo soltado sobre la ventana. `SPEC.md` §24.
   *
   * La ruta que se enseña es la primera con varias, y la única con una.
   * Rust calcula una mejor —la carpeta común, si la hay— y la manda por
   * `scan:started`; esto es solo lo que se ve mientras llega. */
  const openDropped = useCallback(
    (paths: string[]) => start(() => openPaths(paths), paths[0] ?? ""),
    [start],
  );

  const pickAndScan = useCallback(async () => {
    const folder = await chooseFolder().catch((error: CvErrorPayload) => {
      onError(error);
      return null;
    });
    /* `null` es "el usuario canceló el diálogo", no un fallo. */
    if (folder === null) return;

    await openSource(folder);
  }, [onError, openSource]);

  const cancel = useCallback(async () => {
    const { scanId } = useLibrary.getState();
    if (scanId === null) return;
    await cancelScan(scanId).catch((error: CvErrorPayload) => onError(error));
  }, [onError]);

  return { openSource, openDropped, pickAndScan, cancel };
}
