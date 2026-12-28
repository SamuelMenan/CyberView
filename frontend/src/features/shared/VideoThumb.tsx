import { useCallback, useEffect, useRef, useState } from "react";

import "./VideoThumb.css";

/* ═══════════════════════════════════════════════════════════════════════
 * VideoThumb — la pantallita del vídeo.
 *
 * `PLAN.md` §8 decidió la cascada y esto es esa cascada, de más barata y
 * fiable a menos:
 *
 *   1. el `.THM` hermano   la cámara ya dejó un JPEG de 160×120 al lado
 *                          del vídeo. Lo sirve `cvthumb://` como
 *                          cualquier miniatura, con su caché. Cubre la
 *                          mayoría de compactas de los 2000.
 *   2. un fotograma        el original por `cvmedia://`, parado en el
 *                          segundo 1. Cubre MP4/H.264 y algunos MOV, que
 *                          es lo que WebView2 sabe decodificar.
 *   3. tira de película    ni una cosa ni la otra.
 *
 * # La tira NO es el último paso: es el FONDO
 *
 * Primero esto era una máquina de estados —empezar por el 1, bajar al 2
 * si fallaba, acabar en el 3— y tenía un agujero que se vio en cuanto se
 * usó de verdad: **cada bajada depende de que llegue un aviso de fallo**.
 * Un `<img>` cuya petición se queda colgada no dispara `error` nunca, así
 * que no baja nunca, así que el pozo se queda vacío para siempre. Y "no
 * se ve nada" es exactamente el síntoma que no distingue un fallo de otro.
 *
 * Ahora la tira está **siempre pintada, debajo**, y la miniatura se
 * dibuja encima cuando y si llega. El pozo no puede quedarse vacío
 * aunque fallen los dos niveles de arriba, aunque fallen en silencio, y
 * aunque falle de una forma que todavía no se me haya ocurrido. Lo que se
 * ve es lo peor que puede pasar, no lo que pasa cuando todo va bien.
 *
 * Y la tira lleva la extensión escrita. Es lo que pedía `PLAN.md` §8
 * ("tira de película, etiqueta `AVI · MJPEG` y duración") y además dice
 * de un vistazo POR QUÉ no hay miniatura: un `.MPG` de 2003 no lo
 * decodifica WebView2 ni lo decodifica nadie sin ffmpeg, que está
 * descartado.
 *
 * # Por qué el estado vive aquí y no en la celda
 *
 * Porque `GalleryCell` no puede tener estado: la cuadrícula está
 * virtualizada y recicla las celdas, así que una celda que recuerda algo
 * se lo deja puesto al archivo siguiente. Aquí sí puede estar, porque
 * quien monta esto le pone `key` con la ruta.
 * ═══════════════════════════════════════════════════════════════════════ */

/** Segundos del vídeo. El fotograma 0 suele ser el obturador: negro. */
const POSTER_AT = 1;

/**
 * Cuánto se espera a que aparezca un fotograma antes de soltar el
 * elemento.
 *
 * Hay formatos que ni fallan ni pintan: el elemento se queda cargando
 * para siempre. Con la tira debajo eso ya no deja un hueco vacío, pero un
 * decodificador colgado por celda sí sigue costando, y no hay razón para
 * quedárselo.
 */
const POSTER_TIMEOUT_MS = 4000;

/** En qué nivel de la cascada está esta pantallita. */
type Step = "sidecar" | "frame" | "none";

export default function VideoThumb({
  thumb,
  original,
  label,
}: {
  /** `cvthumb://` — nivel 1, el `.THM` hermano. */
  thumb: string;
  /** `cvmedia://` — nivel 2, el original del que sacar un fotograma. */
  original: string;
  /** La extensión, ya en mayúsculas: lo que se escribe en la tira. */
  label?: string;
}) {
  const [step, setStep] = useState<Step>("sidecar");

  /* Estable a propósito: `Poster` lo mete en un efecto, y una función
   * nueva en cada render reiniciaría el plazo en cada render. */
  const giveUp = useCallback(() => setStep("none"), []);

  return (
    <div className="video-thumb" data-picture>
      <FilmStrip label={label} />

      {/* `alt` vacío: el nombre ya lo da el `figcaption` de la celda o la
          fila del panel. Un 404 —lo que devuelve `cvthumb://` cuando el
          vídeo no tiene hermano— baja al nivel 2. */}
      {step === "sidecar" && (
        <img src={thumb} alt="" onError={() => setStep("frame")} />
      )}

      {step === "frame" && <Poster src={original} onFail={giveUp} />}
    </div>
  );
}

/* El nivel 2: el original, parado en un fotograma.
 *
 * # Por qué el fotograma no pasa por un canvas
 *
 * Lo obvio sería dibujarlo en un `<canvas>` y guardar un `toDataURL()`
 * para no tener un decodificador abierto por celda. No se puede sin tocar
 * Rust: `cvmedia://` es otro origen que la página, así que dibujar ese
 * vídeo **contamina** el canvas y `toDataURL()` lanza `SecurityError`.
 * Arreglarlo pide cabeceras CORS en el protocolo, y con peticiones por
 * rango eso es una tarde de depurar CORS en un esquema propio dentro de
 * WebView2. El elemento pausado da el mismo píxel sin nada de eso.
 *
 * Lo que cuesta: un decodificador por celda visible. La cuadrícula está
 * virtualizada, así que son las ~14 en pantalla y no las 500 de la
 * tarjeta. Si algún día duele, el arreglo es el canvas de arriba. */
function Poster({ src, onFail }: { src: string; onFail: () => void }) {
  /* Un ref y no estado: esto no se pinta, solo decide si el plazo que ya
   * está en marcha tiene algo que decir. Con estado, cada fotograma que
   * llega provocaría un render de más en catorce celdas a la vez. */
  const painted = useRef(false);

  useEffect(() => {
    painted.current = false;
    const timer = setTimeout(() => {
      if (!painted.current) onFail();
    }, POSTER_TIMEOUT_MS);

    return () => clearTimeout(timer);
  }, [onFail, src]);

  return (
    <video
      key={src}
      src={src}
      /* `metadata` y no `auto`: lo único que hace falta es poder buscar.
         Con `auto`, catorce celdas se traerían catorce vídeos enteros. */
      preload="metadata"
      muted
      playsInline
      /* No es un reproductor: no se enfoca, no tiene mandos y no aporta
         nombre accesible — el de la celda ya lo da el `figcaption`. */
      tabIndex={-1}
      aria-hidden="true"
      onLoadedMetadata={(event) => {
        const el = event.currentTarget;

        /* Sin pista de vídeo decodificada no hay fotograma que buscar.
         *
         * `videoWidth` a cero con el archivo ya abierto significa que
         * WebView2 entendió el contenedor pero NO el códec de imagen —el
         * caso clásico es un MP4 con MPEG-4 Part 2, que muchas compactas
         * escribían y Chromium no decodifica— y a menudo el audio sí. El
         * elemento no da error: reproduce, sonando, sin imagen. Se suelta
         * ya en vez de esperar el plazo entero. */
        if (el.videoWidth === 0) {
          onFail();
          return;
        }

        const length = el.duration;
        if (!Number.isFinite(length) || length <= 0) return;
        el.currentTime = Math.min(POSTER_AT, length / 2);
      }}
      /* `seeked` y no `loadeddata`: lo que hay que confirmar es que el
         fotograma que se ve es el que se pidió, no que haya llegado el
         primer byte decodificable. */
      onSeeked={() => {
        painted.current = true;
      }}
      onError={onFail}
    />
  );
}

/* El fondo. Una tira de película: dos bandas de perforaciones y el hueco
 * del fotograma, dibujada como los iconos del riel —rejilla de 16,
 * `currentColor`— para que herede el color de donde se monte. */
function FilmStrip({ label }: { label?: string }) {
  return (
    <div className="video-strip">
      <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M1 3h14v10H1z M2.4 4.3h1.6v1.4H2.4z M2.4 7.3h1.6v1.4H2.4z M2.4 10.3h1.6v1.4H2.4z M12 4.3h1.6v1.4H12z M12 7.3h1.6v1.4H12z M12 10.3h1.6v1.4H12z M5.3 4.3h5.4v7.4H5.3z"
        />
      </svg>
      {label !== undefined && <span className="video-strip-ext">{label}</span>}
    </div>
  );
}
