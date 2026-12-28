/* Si un vídeo tiene imagen que WebView2 sepa enseñar, y la copia que hace
 * falta cuando no la tiene.
 *
 * # El fallo que esto arregla
 *
 * Abrir un vídeo de la tarjeta sonaba antes de verse, y cuando por fin se
 * veía iba desincronizado «como una ardilla». Los tres síntomas —audio
 * prematuro, desfase y espera— eran **uno solo**: la comprobación de si
 * había imagen se hacía cargando el original en el `<video>` del visor,
 * que lleva `autoPlay`. O sea que para saber si se podía ver, se
 * reproducía. Y WebView2 decodifica el audio de estos MP4 aunque no sepa
 * decodificar su imagen: sonaba el original durante toda la conversión, y
 * al llegar la copia el elemento se rehacía desde el segundo cero con
 * medio vídeo ya oído.
 *
 * No hace falta reproducir nada para saberlo. `videoWidth` está en
 * `loadedmetadata`, y `VideoThumb` ya lo comprobaba bien: `metadata`,
 * `muted` y sin `autoPlay`.
 *
 * # Por qué el elemento del sondeo no está en el árbol
 *
 * Porque no se ve. Un `<video>` oculto en React es un nodo que hay que
 * montar, posicionar y acordarse de desmontar, y el desmontado es justo
 * lo que salía mal antes: el comentario de `ViewerView` ya avisaba de
 * elementos «reproduciendo el sonido del que ya no se ve». Un elemento
 * suelto que se crea, contesta y se suelta no puede quedarse en ninguna
 * parte, y además sirve igual desde un hook que no pinta nada — que es lo
 * que necesita el adelanto de la conversión.
 */

import { useEffect, useState } from "react";

import { originalUrl } from "../../services/media";
import { hasStandIn } from "../../services/standIn";
import { useLibrary } from "../../store/library";
import { usePlayable } from "../../store/playable";
import { useSelection } from "../../store/selection";
import type { MediaKind } from "../../types/media";

/**
 * Cuánto se espera a que el archivo diga sus metadatos.
 *
 * El mismo plazo que `VideoThumb`, y por el mismo motivo: hay formatos
 * que ni fallan ni contestan, y el elemento se queda cargando para
 * siempre. Al vencer se responde que NO hay imagen, que es la respuesta
 * útil — manda intentar la conversión, que es la única salida que queda.
 */
const PROBE_TIMEOUT_MS = 4000;

/**
 * Cuánto se espera antes de adelantar la conversión de lo seleccionado.
 *
 * Seleccionar es un gesto barato: se pasa por veinte celdas con las
 * flechas en dos segundos. Sin esta pausa, cada celda de vídeo por la que
 * pasa el cursor arrancaría —y cancelaría— una conversión. Con ella, solo
 * arranca la de un archivo en el que alguien se ha parado.
 */
const PREFETCH_DELAY_MS = 900;

/** Lo que se sabe de la imagen del vídeo abierto. */
export type Picture = "probing" | "ok" | "none";

/**
 * Pregunta al decodificador si ese vídeo tiene imagen, sin reproducirlo.
 *
 * `videoWidth` a cero con el archivo ya abierto significa que WebView2
 * entendió el contenedor y no el códec de imagen: el caso clásico es un
 * MP4 con MPEG-4 Part 2, que es lo que escribían las compactas de los
 * 2000 y lo que hay en la tarjeta.
 *
 * # Lo que esta comprobación se deja
 *
 * Hay formatos que no llevan el tamaño en el contenedor y lo sueltan al
 * decodificar el primer fotograma. Para ellos esto responde que no hay
 * imagen y se convierte un vídeo que se veía solo. Cuesta una conversión
 * de más y **no rompe nada** —la copia se reproduce igual—, mientras que
 * esperar por si acaso costaría cuatro segundos de espera en TODOS los
 * vídeos de la tarjeta, que son justo los que sí la necesitan.
 */
export function probePicture(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const el = document.createElement("video");
    let done = false;

    const finish = (has: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);

      /* Parado y suelto antes de soltar la referencia. Sin esto Chromium
       * puede quedarse con la descarga en marcha —y en un archivo grande
       * eso es ancho de banda de disco compitiendo con la conversión que
       * está a punto de empezar. */
      el.pause();
      el.removeAttribute("src");
      el.load();

      resolve(has);
    };

    const timer = setTimeout(() => finish(false), PROBE_TIMEOUT_MS);

    /* `metadata` y no `auto`: lo único que se pregunta es el tamaño. */
    el.preload = "metadata";
    el.muted = true;
    el.addEventListener("loadedmetadata", () => finish(el.videoWidth > 0));
    /* Un error también es "no se puede ver". La conversión es la única
     * salida que queda, y si tampoco puede, el visor ofrece Windows. */
    el.addEventListener("error", () => finish(false));
    el.src = url;
  });
}

/**
 * Qué se sabe de la imagen del archivo abierto.
 *
 * Con una foto, o sin nada abierto, responde `ok`: no hay nada que
 * sondear y el visor no tiene por qué esperar a nadie.
 */
export function useVideoPicture(path: string | undefined, kind: MediaKind | undefined): Picture {
  const [picture, setPicture] = useState<Picture>("ok");

  useEffect(() => {
    if (path === undefined || kind !== "video") {
      setPicture("ok");
      return;
    }

    /* En demo no hay Tauri y `cvmedia://` no lo atiende nadie: el sondeo
     * fallaría siempre y la pantalla de muestra se llenaría de avisos de
     * conversión que no existen. Es la misma bifurcación que hacen
     * `services/media.ts` y `thumbs.ts`, por la misma razón. */
    if (hasStandIn()) {
      setPicture("ok");
      return;
    }

    let current = true;
    setPicture("probing");

    void probePicture(originalUrl(path)).then((has) => {
      /* Se cambió de archivo mientras se sondeaba: la respuesta es de
       * otro, y aplicarla pintaría el aviso sobre el vídeo siguiente.
       * Mismo cuidado que `useMetadata` y que `store/playable`. */
      if (!current) return;
      setPicture(has ? "ok" : "none");
    });

    return () => {
      current = false;
    };
  }, [kind, path]);

  return picture;
}

/**
 * Adelanta la conversión del vídeo **seleccionado**, antes de abrirlo.
 *
 * Elegir una celda pasa varios segundos antes de entrar en ella, y esos
 * segundos son gratis: si al abrir el vídeo la copia ya está hecha, no
 * hay espera que enseñar. `usePlayable.ensure` es idempotente, así que el
 * visor puede volver a pedir lo mismo sin que pase nada.
 *
 * # Lo que esto NO es
 *
 * No es preparar la tarjeta entera. `store/playable.ts` lo descartó por
 * escrito —son gigas y horas de ventilador para vídeos que quizá nadie
 * mire— y sigue descartado: aquí hay como mucho **una** conversión, la
 * del archivo en el que alguien se ha parado, y cambiar de archivo
 * cancela la anterior.
 */
export function usePicturePrefetch(): void {
  const selectedId = useSelection((s) => s.selectedId);
  const items = useLibrary((s) => s.items);
  const ensure = usePlayable((s) => s.ensure);

  const selected = items.find((item) => item.id === selectedId);
  /* Solo la ruta y solo si es vídeo: así el efecto depende de una cadena
   * y no del objeto, y no se reinicia en cada lote del escaneo. */
  const path = selected?.kind === "video" ? selected.path : undefined;

  useEffect(() => {
    if (path === undefined || hasStandIn()) return;

    let current = true;
    let started = false;

    const timer = setTimeout(() => {
      /* El visor ya se ocupó de este archivo: él sondea al abrirlo y sin
       * esperar, así que repetirlo sería un segundo decodificador
       * leyendo lo mismo. Se mira el store directamente, sin
       * suscribirse: esto no pinta nada. */
      if (usePlayable.getState().path === path) return;

      void probePicture(originalUrl(path)).then((has) => {
        if (!current || has) return;
        started = true;
        ensure(path);
      });
    }, PREFETCH_DELAY_MS);

    return () => {
      current = false;
      clearTimeout(timer);

      /* Se ha cambiado de selección. Lo que se arrancó aquí se suelta:
       * convertir para un archivo que ya nadie mira es ventilador por
       * nada, y es el caso normal —se pasa de celda en celda.
       *
       * Solo lo que se arrancó AQUÍ. Si la conversión en curso la pidió
       * el visor, es suya y él la suelta al cerrarse; cancelarla desde
       * aquí dejaría el vídeo abierto esperando una copia que ya nadie
       * está haciendo. */
      if (started && usePlayable.getState().path === path) usePlayable.getState().reset();
    };
  }, [ensure, path]);
}
