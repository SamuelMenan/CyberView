/* Mantener el store de unidades al día, mientras la ventana viva.
 *
 * La vista no debe saber que esto llega por un evento ni que hay que
 * darse de baja. Se monta una vez en el chasis y el store se llena solo.
 *
 * Aquí tampoco hay `invoke()`: se llama a `services/`, que es quien lo
 * tiene.
 *
 * # Por qué se monta en el chasis y no en la pantalla de origen
 *
 * Porque el menú `Open Camera` también lo lee, y ese vive en el chasis y
 * sigue existiendo cuando la pantalla de origen ya no está. Montarlo en
 * `HomeView` haría que el menú se quedara sin unidades en cuanto el
 * usuario mirara la biblioteca.
 */

import { useEffect } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";

import { cameraCards, detectCamera, listDrives, subscribeToDrives } from "../../services/drives";
import { useDrives } from "../../store/drives";
import type { Drive } from "../../types/media";

export function useDriveWatch(): void {
  useEffect(() => {
    /* Fuera de Tauri —el `?demo=1` de Chrome— no hay nadie al otro lado.
     * `cancelled` evita que una respuesta tardía escriba en un store que
     * ya nadie mira, que es la fuga clásica de un efecto asíncrono. */
    let cancelled = false;
    let unlisten: UnlistenFn | null = null;
    let receivedEvent = false;
    const probes = new Map<string, symbol>();
    const update = (drives: Drive[]) => {
      if (cancelled) return;
      useDrives.getState().setDrives(drives);
      const cards = cameraCards(drives);
      for (const mount of probes.keys()) {
        if (!cards.some((card) => card.mount === mount)) probes.delete(mount);
      }
      for (const card of cards) {
        if (probes.has(card.mount)) continue;
        const generation = Symbol(card.mount);
        probes.set(card.mount, generation);
        void detectCamera(card.mount).catch(() => null).then((model) => {
          if (!cancelled && probes.get(card.mount) === generation) {
            useDrives.getState().setCameraModel(card.mount, model);
          }
        });
      }
    };

    /* Escuchar ANTES de preguntar: si una tarjeta se enchufa entre la
     * foto y la suscripción, el evento que lo cuenta no lo oiría nadie y
     * el panel se quedaría con la lista vieja hasta el siguiente cambio. */
    void subscribeToDrives((drives) => {
      receivedEvent = true;
      update(drives);
    })
      .then((off) => {
        if (cancelled) {
          off();
          return;
        }
        unlisten = off;
      })
      /* Sin Tauri no hay evento al que suscribirse, y eso no es un fallo
       * que enseñar: el programa funciona igual eligiendo carpeta. */
      .catch(() => {});

    void listDrives()
      .then((drives) => {
        if (!receivedEvent) update(drives);
      })
      /* Se queda sin tarjetas hasta el próximo aviso, que llega solo. */
      .catch(() => {});

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);
}
