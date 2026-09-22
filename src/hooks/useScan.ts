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
import { cancelScan, scanFolder, subscribeToScan } from "../services/scan";
import { useLibrary } from "../store/library";
import type { CvErrorPayload } from "../types/ipc";

interface UseScan {
  /** Escanea una ruta concreta. El punto de entrada único. */
  openSource: (path: string) => Promise<void>;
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
   * detectada y —cuando exista— lo que se suelte sobre la ventana. Tres
   * gestos distintos que significan lo mismo: "mira aquí". Tenerlo tres
   * veces sería tres sitios donde arreglar el mismo fallo. */
  const openSource = useCallback(
    async (folder: string) => {
      stopListening();

      /* Escuchar ANTES de arrancar. `scan_folder` lanza el recorrido y
       * luego devuelve el id, así que suscribirse después llega tarde: una
       * carpeta pequeña termina antes de que los oyentes existan y la
       * pantalla se queda en SCANNING para siempre. */
      const subscription = await subscribeToScan({
        onBatch: ({ items }) => useLibrary.getState().addBatch(items),
        onProgress: ({ dirs, files, bytes }) =>
          useLibrary.getState().setProgress({ dirs, files, bytes }),
        onError: ({ path, code }) => useLibrary.getState().addSkipped({ path, code }),
        onFinished: ({ totals }) => {
          useLibrary.getState().finishScan(totals);
          stopListening();
        },
      });
      unlisten.current = subscription.unlisten;

      let scanId: string;
      try {
        scanId = await scanFolder(folder);
      } catch (error) {
        /* Si arrancar falla no hay escaneo al que atarse, y unos oyentes
         * sin dueño se quedarían guardando eventos ajenos para siempre. */
        stopListening();
        onError(error as CvErrorPayload);
        return;
      }

      useLibrary.getState().startScan(scanId, folder);
      subscription.attach(scanId);
    },
    [onError, stopListening],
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

  return { openSource, pickAndScan, cancel };
}
