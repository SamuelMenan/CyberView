import { useCallback, useEffect, useRef } from "react";

import "./ViewerView.css";

import { useVideoPicture } from "../hooks/usePicture";
import { useReel } from "../hooks/useReel";
import { openInSystemPlayer, originalUrl } from "../services/media";
import { pixelsForUnits, wholeThumbUrl } from "../services/thumbs";
import { usePlayback } from "../store/playback";
import { usePlayable } from "../store/playable";
import { useUi } from "../store/ui";
import { STRINGS } from "../strings";
import { VOLUME_STEP } from "../utils/track";

/* ═══════════════════════════════════════════════════════════════════════
 * ViewerView — la foto a tamaño completo, dentro del escenario.
 *
 * `SPEC.md` §12: la imagen ocupa la mayor parte del centro, ESC cierra y
 * las flechas pasan. El panel derecho ya enseña el archivo y su EXIF, así
 * que aquí no se repite: la ficha la lleva `CardInfo`, que no cambia al
 * entrar.
 *
 * # De dónde salen los bytes
 *
 * De `cvmedia://`, nunca del IPC. `CLAUDE.md` lo dice sin matices y la
 * razón se ve en un vídeo: no se puede buscar dentro de un array que
 * primero hay que copiar entero al otro lado. Aquí el `<img>` y el
 * `<video>` piden lo suyo y WebView2 hace el resto — incluido pedir solo
 * el trozo que va a reproducir.
 *
 * # Lo que NO hace todavía
 *
 * Zoom. `PLAN.md` §15 lo tiene abierto a propósito: "zoom razonable"
 * admite media docena de lecturas y ninguna se decide sin verla. La foto
 * se ajusta al escenario, que es lo que pide el SPEC para empezar.
 *
 * # Pantalla completa
 *
 * Es de VENTANA, no un truco de CSS: la ventana ocupa el monitor de
 * verdad y la barra de tareas desaparece. Un "pantalla completa" que solo
 * estira el visor dentro de una skin de 734du sería un rótulo mintiendo,
 * y aquí la skin es pequeña a propósito.
 *
 * Lo que se mueve para conseguirlo está repartido, y esto es el mando:
 * `store/ui.ts` levanta la bandera y pide el cambio a la ventana,
 * `ShellFrame` quita el recorte de la silueta, `ShellBody.css` sube el
 * escenario por encima del chasis y `useWindowMode` deja de sondear
 * mientras dura. Cada pieza hace lo suyo donde vive.
 *
 * Vale para foto y para vídeo. `SPEC.md` §13 lo pide para el reproductor,
 * pero mirar una foto a pantalla completa es exactamente lo que hace una
 * cámara, y el visor es el mismo.
 * ═══════════════════════════════════════════════════════════════════════ */

/* El paso del fotograma fijo, en unidades de diseño.
 *
 * Grande a propósito: esto ocupa el escenario entero, no una celda. El
 * techo real lo pone el Shell, que da 1024px como mucho, y nada de esto
 * amplía nunca — así que lo que se ve es lo que Windows supo sacar, ni un
 * píxel estirado. */
const STILL_STEP = 420;

/* Los dos glifos del visor, dibujados y no escritos: la «×» de una fuente
 * cualquiera no está centrada ni mide lo mismo en dos equipos. Mismo
 * criterio y misma rejilla de 16 que `LibraryRail` y `TransportBar`. */
function CloseGlyph() {
    return (
        <svg viewBox="0 0 16 16" aria-hidden="true">
            <path
                d="M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
            />
        </svg>
    );
}

/* Cuatro escuadras. Hacia fuera para entrar a pantalla completa y hacia
 * dentro para salir: el icono dice A DÓNDE lleva, igual que hacían los dos
 * rótulos que sustituye. */
function FullscreenGlyph({ on }: { on: boolean }) {
    return (
        <svg viewBox="0 0 16 16" aria-hidden="true">
            <path
                d={
                    on
                        ? "M7 1.6v5.4H1.6M9 14.4V9h5.4"
                        : "M1.6 5.6V1.6H6M14.4 10.4v4H10"
                }
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
            />
        </svg>
    );
}

export default function ViewerView() {
  const setView = useUi((s) => s.setView);

  /* Se pasa por lo que la galería estaba enseñando, no por la biblioteca
   * entera: entrar desde PHOTOS y que la flecha derecha saque un vídeo
   * sería pasar a otra lista sin avisar. Y es el MISMO carrete que
   * recorren los botones de anterior y siguiente del pie del chasis: dos
   * formas de pasar de foto acaban desincronizándose. */
  const { items: reel, index, current, step } = useReel();

  const attach = usePlayback((s) => s.attach);
  const report = usePlayback((s) => s.report);
  const toggle = usePlayback((s) => s.toggle);
  const volume = usePlayback((s) => s.volume);
  const setVolume = usePlayback((s) => s.setVolume);
  const toggleMute = usePlayback((s) => s.toggleMute);
  const video = useRef<HTMLVideoElement>(null);

  /* Si este vídeo tiene imagen que WebView2 sepa enseñar.
   *
   * Se pregunta SIN reproducir: un elemento suelto, con `metadata`,
   * `muted` y sin `autoPlay`. Antes se preguntaba cargando el original en
   * el `<video>` de abajo, que lleva `autoPlay`, y de ahí salían los tres
   * síntomas del vídeo que sonaba antes de verse y luego iba
   * desincronizado. Todo el razonamiento está en `hooks/usePicture.ts`. */
  const picture = useVideoPicture(current?.path, current?.kind);

  /* La copia reproducible, cuando WebView2 no puede con el original. */
  const copyFor = usePlayable((s) => s.path);
  const copyStatus = usePlayable((s) => s.status);
  const copyFraction = usePlayable((s) => s.fraction);
  const copyPath = usePlayable((s) => s.copy);
  const ensureCopy = usePlayable((s) => s.ensure);
  const resetCopy = usePlayable((s) => s.reset);

  /* Con copia lista se reproduce LA COPIA. Es un `.mp4` corriente en la
   * caché, así que `cvmedia://` lo sirve igual que cualquier otra cosa —
   * con sus rangos— y el transporte, el volumen y la pantalla completa
   * siguen funcionando sin enterarse de nada. */
  const ready =
    current !== undefined &&
    copyStatus === "ready" &&
    copyFor === current.path &&
    copyPath !== null;
  const source = ready && copyPath !== null ? copyPath : current?.path;
  const src = source === undefined ? undefined : originalUrl(source);

  /* Sondear y reproducir, que antes eran lo mismo, ahora son dos pasos.
   *
   * El reproductor no se monta hasta saber QUÉ fuente es la buena: el
   * original si tiene imagen, la copia si no. Montarlo antes es lo que
   * hacía que el original empezara a sonar mientras se convertía, y que
   * al llegar la copia el elemento se rehiciera desde cero con medio
   * vídeo ya oído — el desfase «como una ardilla».
   *
   * Una foto no tiene nada que sondear y se monta igual que siempre. */
  const playable =
    current !== undefined && (current.kind !== "video" || picture === "ok" || ready);

  const fullscreen = useUi((s) => s.fullscreen);
  const setFullscreen = useUi((s) => s.setFullscreen);

  /* Cerrar sale de pantalla completa por el camino de siempre: lo hace
   * `setView`, que es quien sabe que fuera del visor no hay pantalla
   * completa que valga. Aquí no hay que acordarse de nada. */
  const close = useCallback(() => setView("library"), [setView]);

  /* El `<video>` se engancha al store para que lo mande el transporte del
   * pie, que está fuera de esta vista. Y se suelta al salir: si no, el
   * pomo del chasis seguiría creyendo que manda sobre un elemento que
   * React ya ha desmontado. */
  useEffect(() => {
    attach(video.current);
    return () => attach(null);
  }, [attach, playable, src]);

  /* El teclado va al documento y no al contenedor: la foto no es
   * enfocable y exigir que lo fuera solo para poder pasar de imagen sería
   * pedirle al usuario que adivine dónde está el foco. */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      /* Escribiendo en un campo, ninguna de estas teclas es un atajo.
       *
       * A tamaño completo la barra de herramientas —con su búsqueda—
       * sigue montada con el visor abierto, así que teclear "m" en ella
       * silenciaba el vídeo y un espacio lo pausaba. El foco decide: si
       * está en un campo, las teclas son texto. */
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable) return;
      }

      if (event.key === "Escape") {
        /* Primero deshace lo último. Salir del visor de golpe desde
         * pantalla completa deja al usuario dos pasos por detrás de donde
         * creía estar, y es lo que hace cualquier reproductor. */
        if (fullscreen) {
          setFullscreen(false);
          return;
        }
        close();
        return;
      }

      /* Alt+Intro es el gesto de WMP, y F11 el de Windows. Los dos llevan
       * al mismo sitio: no hay razón para elegir cuál se sabe el usuario. */
      if ((event.altKey && event.key === "Enter") || event.key === "F11") {
        event.preventDefault();
        setFullscreen(!fullscreen);
        return;
      }

      /* Con Ctrl o Alt de por medio, esto no es un atajo del visor.
       *
       * Las teclas sueltas de aqui abajo son de una letra, y hay atajos
       * del programa que empiezan igual: Ctrl+Shift+M abre la sonda de
       * vídeo y además silenciaba el vídeo, que es el tipo de sorpresa
       * que hace dudar de si el atajo funcionó. */
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
        return;
      }

      /* Arriba y abajo mueven el volumen. Es lo que se espera de ellas en
       * un reproductor, y a pantalla completa —donde el mando del pie
       * está tapado por el propio vídeo— son el camino corto. */
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setVolume(volume + VOLUME_STEP);
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setVolume(volume - VOLUME_STEP);
        return;
      }
      if (event.key === "m" || event.key === "M") {
        event.preventDefault();
        toggleMute();
        return;
      }

      /* Espacio reproduce y pausa, como en cualquier reproductor. Se
       * previene porque en un documento desplaza la página. */
      if (event.key === " ") {
        event.preventDefault();
        toggle();
      }
    };

    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close, fullscreen, setFullscreen, setVolume, step, toggle, toggleMute, volume]);

  /* Cuando el sondeo dice que la imagen no se puede decodificar, se pide
   * la copia. No antes: convertir un vídeo que sí se ve sería gastar
   * disco y ventilador para nada.
   *
   * Y ahora se pide SIN que suene nada, que es lo que cambia: antes esta
   * misma condición llegaba con el original ya reproduciéndose. */
  useEffect(() => {
    if (current !== undefined && picture === "none") ensureCopy(current.path);
  }, [current, ensureCopy, picture]);

  /* Al pasar de archivo —o al cerrar— se suelta lo que hubiera: una
   * conversión en marcha para un vídeo que ya nadie mira es ventilador
   * por nada. `resetCopy` cancela el trabajo en Rust. */
  useEffect(() => {
    return () => resetCopy();
  }, [current?.path, resetCopy]);

  /* Sin nada que enseñar no hay visor. Pasa al borrarse la tarjeta con el
   * visor abierto, y quedarse en negro sería peor que volver. */
  useEffect(() => {
    if (current === undefined) setView("library");
  }, [current, setView]);

  if (current === undefined || src === undefined) return null;

  return (
    <div className="viewer">
      <div className="viewer-frame">
        {/* Mientras no haya reproductor, el escenario no tiene por qué
            quedarse en negro: la misma miniatura que sale en la
            cuadrícula —la que Windows sabe sacar aunque WebView2 no—
            sirve de fotograma fijo. Ver `media/shell_thumb.rs`.

            Sale también durante el SONDEO, que dura lo que tarda el
            archivo en decir sus metadatos. Antes ese hueco era negro con
            audio, que es indistinguible de un programa roto; ahora es el
            fotograma del vídeo, quieto, que es lo que pasa de verdad.

            Va ANTES del `<video>` en el árbol, o sea DEBAJO: cuando el
            reproductor llega, lo tapa. */}
        {current.kind === "video" && !playable && (
          <img
            className="viewer-still"
            src={wholeThumbUrl(current.path, pixelsForUnits(STILL_STEP))}
            alt=""
          />
        )}

        {current.kind !== "video" ? (
          <img key={current.path} className="viewer-media" src={src} alt={current.fileName} />
        ) : playable ? (
          /* Sin `controls`: los mandos son el pomo y la barra del pie del
           * chasis, que es donde los pone la referencia. Los del
           * navegador son una capa ajena encima del aparato.
           *
           * `key` con la ruta: sin él, React reutiliza el mismo elemento
           * al pasar de vídeo y Chromium se queda con el anterior
           * cargado, reproduciendo el sonido del que ya no se ve.
           *
           * El tiempo lo cuenta el propio elemento y se informa desde sus
           * eventos. Un contador aparte se desincroniza en cuanto el
           * vídeo se atasca cargando, y entonces la barra dice una cosa y
           * la imagen otra. */
          <video
            /* La clave es el `src` y no la ruta del archivo: al llegar la
               copia hay que rehacer el elemento para que cargue la otra
               fuente. Con la ruta del original, React reutilizaría el
               mismo `<video>` y se quedaría con el que no se ve. */
            key={src}
            ref={video}
            className="viewer-media"
            src={src}
            autoPlay
            onPlay={() => report({ playing: true })}
            onPause={() => report({ playing: false })}
            onEnded={() => report({ playing: false })}
            onTimeUpdate={(event) => report({ position: event.currentTarget.currentTime })}
            /* Ya no se comprueba aquí si hay imagen, y ese es el arreglo.
               Cuando este elemento existe, la pregunta ya está contestada
               —la contestó el sondeo de `usePicture`, sin sonar— y la
               fuente es la buena. Tampoco hay nada que reanudar: el
               original no llegó a reproducirse, así que empezar en cero
               es empezar donde toca. */
            onLoadedMetadata={(event) =>
              report({ duration: event.currentTarget.duration, position: 0 })
            }
            /* Un clic en la imagen reproduce y pausa: es lo que hace todo
               el mundo sin pensarlo, y el pomo está lejos, al pie. */
            onClick={toggle}
          />
        ) : null}
      </div>

      {/* Qué está pasando con la imagen. Un escenario quieto sin
          explicación es indistinguible de un fallo del programa, y no lo
          es: o se está preparando la copia, o Windows tampoco puede.

          Durante el sondeo no dice nada, y es deliberado: dura lo que
          tarda el archivo en decir sus metadatos —décimas— y un rótulo
          que aparece y desaparece en ese tiempo es un parpadeo, no una
          explicación. */}
      {current.kind === "video" && picture === "none" && !ready && (
        <div className="viewer-notice">
          <p className="viewer-notice-text">
            {copyStatus === "preparing"
              ? `${STRINGS.viewer.preparing} ${Math.round(copyFraction * 100)}%`
              : STRINGS.viewer.noPicture}
          </p>

          {/* Baja aquí desde la barra de mandos, y no se borra con ella:
              no es un "abrir con" genérico que sobre, es la ÚNICA salida
              que le queda a ese archivo. Su sitio estaba al lado del
              aviso que explica por qué hace falta — ahí dice qué pasa y
              qué se puede hacer, en vez de repartirlo por la pantalla. */}
          {copyStatus === "failed" && (
            <button
              type="button"
              className="cv-btn cv-out viewer-escape"
              onClick={() => {
                /* Si Windows no puede abrirlo tampoco, no se interrumpe a
                   nadie: el aviso de encima ya explica la situación. */
                void openInSystemPlayer(current.path).catch(() => {});
              }}
            >
              {STRINGS.viewer.playInWindows}
            </button>
          )}
        </div>
      )}

      {/* Dos mandos y nada más, uno en cada esquina de la derecha.

          Lo que había aquí era una barra flotante con cinco botones
          rotulados, y cuatro de ellos sobraban: ANTERIOR y SIGUIENTE los
          hacen ya las flechas del teclado y los botones del transporte
          del chasis, y el volumen lo mueven las flechas arriba y abajo.
          Sobre una fotografía, cada mando de más es un trozo de foto
          menos. */}
      <button
        type="button"
        className="viewer-key cv-out"
        title={STRINGS.viewer.close}
        aria-label={STRINGS.viewer.close}
        onClick={close}
      >
        <CloseGlyph />
      </button>

      <button
        type="button"
        className="viewer-key is-foot cv-out"
        title={fullscreen ? STRINGS.viewer.exitFullscreen : STRINGS.viewer.fullscreen}
        aria-label={fullscreen ? STRINGS.viewer.exitFullscreen : STRINGS.viewer.fullscreen}
        aria-pressed={fullscreen}
        onClick={() => setFullscreen(!fullscreen)}
      >
        <FullscreenGlyph on={fullscreen} />
      </button>

      {/* El rótulo no es un mando: dice qué se está mirando y por dónde
          se va del carrete, que es lo que pide `SPEC.md` §12. Se queda. */}
      <div className="viewer-bar">
        <span className="viewer-name">{current.fileName}</span>
        <span className="viewer-count">
          {index + 1} / {reel.length}
        </span>
      </div>
    </div>
  );
}
