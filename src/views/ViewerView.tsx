import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import "./ViewerView.css";

import VolumeControl from "../components/VolumeControl";
import { openInSystemPlayer, originalUrl } from "../services/media";
import { pixelsForUnits, wholeThumbUrl } from "../services/thumbs";
import { useLibrary } from "../store/library";
import { usePlayback } from "../store/playback";
import { usePlayable } from "../store/playable";
import { useSelection } from "../store/selection";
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

export default function ViewerView() {
  const items = useLibrary((s) => s.items);
  const filter = useUi((s) => s.filter);
  const setView = useUi((s) => s.setView);
  const selectedId = useSelection((s) => s.selectedId);
  const select = useSelection((s) => s.select);

  /* Se pasa por lo que la galería estaba enseñando, no por la biblioteca
   * entera: entrar desde PHOTOS y que la flecha derecha saque un vídeo
   * sería pasar a otra lista sin avisar. */
  const reel = useMemo(
    () => (filter === "all" ? items : items.filter((item) => item.kind === filter)),
    [filter, items],
  );

  const index = reel.findIndex((item) => item.id === selectedId);
  const current = index === -1 ? undefined : reel[index];

  const attach = usePlayback((s) => s.attach);
  const report = usePlayback((s) => s.report);
  const toggle = usePlayback((s) => s.toggle);
  const volume = usePlayback((s) => s.volume);
  const muted = usePlayback((s) => s.muted);
  const setVolume = usePlayback((s) => s.setVolume);
  const toggleMute = usePlayback((s) => s.toggleMute);
  const video = useRef<HTMLVideoElement>(null);

  /* La ruta del archivo que abrió sin pista de imagen, o `null`.
   *
   * Se guarda la RUTA y no un booleano para que se reinicie sola al pasar
   * de vídeo: comparándola con la actual, el aviso desaparece sin que
   * haya que acordarse de apagarlo en ningún sitio. */
  const [noPicture, setNoPicture] = useState<string | null>(null);

  /* La copia reproducible, cuando WebView2 no puede con el original. */
  const copyFor = usePlayable((s) => s.path);
  const copyStatus = usePlayable((s) => s.status);
  const copyFraction = usePlayable((s) => s.fraction);
  const copyPath = usePlayable((s) => s.copy);
  const ensureCopy = usePlayable((s) => s.ensure);
  const resetCopy = usePlayable((s) => s.reset);

  /* El segundo por el que iba el original, para no volver al principio al
   * cambiar al archivo convertido. Un ref y no estado: cambia treinta
   * veces por segundo y no lo pinta nadie. */
  const resumeAt = useRef(0);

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
  }, [attach, current?.path]);

  const step = useCallback(
    (delta: number) => {
      if (reel.length === 0 || index === -1) return;
      /* Da la vuelta. En un carrete de cámara la última lleva a la
       * primera; parar en seco al final parece que se ha roto. */
      const next = (index + delta + reel.length) % reel.length;
      select(reel[next].id);
    },
    [index, reel, select],
  );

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

  /* Cuando se sabe que la imagen no se puede decodificar, se pide la
   * copia. No antes: convertir un vídeo que sí se ve sería gastar disco y
   * ventilador para nada. */
  useEffect(() => {
    if (current !== undefined && noPicture === current.path) ensureCopy(current.path);
  }, [current, ensureCopy, noPicture]);

  /* Al pasar de archivo —o al cerrar— se suelta lo que hubiera: una
   * conversión en marcha para un vídeo que ya nadie mira es ventilador
   * por nada. `resetCopy` cancela el trabajo en Rust. */
  useEffect(() => {
    resumeAt.current = 0;
    return () => resetCopy();
  }, [current?.path, resetCopy]);

  /* Sin nada que enseñar no hay visor. Pasa al borrarse la tarjeta con el
   * visor abierto, y quedarse en negro sería peor que volver. */
  useEffect(() => {
    if (current === undefined) setView("library");
  }, [current, setView]);

  if (current === undefined) return null;

  /* Con copia lista se reproduce LA COPIA. Es un `.mp4` corriente en la
   * caché, así que `cvmedia://` lo sirve igual que cualquier otra cosa —
   * con sus rangos— y el transporte, el volumen y la pantalla completa
   * siguen funcionando sin enterarse de nada. */
  const ready = copyStatus === "ready" && copyFor === current.path && copyPath !== null;
  const src = ready ? originalUrl(copyPath) : originalUrl(current.path);

  return (
    <div className="viewer">
      <div className="viewer-frame">
        {/* Sin pista de imagen que decodificar, el escenario no tiene por
            qué quedarse en negro: la misma miniatura que sale en la
            cuadrícula —la que Windows sabe sacar aunque WebView2 no—
            sirve de fotograma fijo mientras suena el audio. Ver
            `media/shell_thumb.rs`.

            Va ANTES del `<video>` en el árbol, o sea DEBAJO. Si el vídeo
            acaba pintando —hay formatos que tardan en decir su tamaño—
            lo tapa, que es el orden correcto: el archivo manda sobre su
            sustituto. */}
        {noPicture === current.path && !ready && (
          <img
            className="viewer-still"
            src={wholeThumbUrl(current.path, pixelsForUnits(STILL_STEP))}
            alt=""
          />
        )}

        {current.kind === "video" ? (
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
            onTimeUpdate={(event) => {
              const at = event.currentTarget.currentTime;
              resumeAt.current = at;
              report({ position: at });
            }}
            onLoadedMetadata={(event) => {
              const el = event.currentTarget;
              report({ duration: el.duration, position: 0 });

              /* `videoWidth` a cero con el archivo ya abierto: WebView2
               * entendió el contenedor y no el códec de imagen. Suele
               * pasar con los MP4 que escribían las compactas en MPEG-4
               * Part 2 — el audio sí suena, y el elemento **no da
               * error**, así que sin esto el escenario se queda en negro
               * sonando y parece que el programa se ha roto. */
              setNoPicture(el.videoWidth === 0 ? current.path : null);

              /* Si esto es la copia, se sigue por donde iba el original.
                 Volver al segundo cero después de esperar la conversión
                 sería castigar al que esperó. */
              if (ready && resumeAt.current > 0 && resumeAt.current < el.duration) {
                el.currentTime = resumeAt.current;
              }
            }}
            /* Y se vuelve a mirar cuando el elemento dice su tamaño.
             *
             * `videoWidth` en `loadedmetadata` no es la última palabra:
             * hay formatos que no llevan el tamaño en el contenedor y lo
             * sueltan al decodificar el primer fotograma, y entonces
             * llega por `resize`. Sin esto, un vídeo que SÍ se ve se
             * quedaría con el aviso puesto y con el fotograma fijo
             * encima — o sea, el programa tapando el vídeo. */
            onResize={(event) => {
              if (event.currentTarget.videoWidth > 0) setNoPicture(null);
            }}
            /* Un clic en la imagen reproduce y pausa: es lo que hace todo
               el mundo sin pensarlo, y el pomo está lejos, al pie. */
            onClick={toggle}
          />
        ) : (
          <img key={current.path} className="viewer-media" src={src} alt={current.fileName} />
        )}
      </div>

      {/* Qué está pasando con la imagen. Un escenario negro con sonido es
          indistinguible de un fallo del programa, y no lo es: o se está
          preparando la copia, o Windows tampoco puede. */}
      {noPicture === current.path && !ready && (
        <p className="viewer-notice">
          {copyStatus === "preparing"
            ? `${STRINGS.viewer.preparing} ${Math.round(copyFraction * 100)}%`
            : STRINGS.viewer.noPicture}
        </p>
      )}

      {/* Los controles flotan SOBRE el escenario, no en una barra aparte:
          la barra le quitaría alto a la foto, que es lo único que esta
          pantalla tiene que enseñar. */}
      <div className="viewer-bar">
        {/* Dos filas, y no una.

            En una sola fila el nombre del archivo es lo único que encoge,
            así que con cuatro rótulos largos se quedaba en cero píxeles y
            salía como "M..". Separadas, cada fila manda sobre lo suyo: el
            rótulo se lee entero y los mandos no se aplastan. */}
        <div className="viewer-caption">
          <span className="viewer-name">{current.fileName}</span>
          <span className="viewer-count">
            {index + 1} / {reel.length}
          </span>
        </div>

        <div className="viewer-actions">
        <button
          type="button"
          className="cv-btn cv-out"
          onClick={() => step(-1)}
          disabled={reel.length < 2}
        >
          {STRINGS.viewer.previous}
        </button>

        <button
          type="button"
          className="cv-btn cv-out"
          onClick={() => step(1)}
          disabled={reel.length < 2}
        >
          {STRINGS.viewer.next}
        </button>

        {/* El mando del volumen, SOLO a pantalla completa y solo con
            vídeo. Su sitio es el pie del chasis, que es donde lo pone la
            referencia; aquí aparece porque a pantalla completa ese pie
            está debajo del propio vídeo. Es la misma pieza, no una copia.

            Con una foto no sale: un mando de volumen sobre una fotografía
            no controla nada. */}
        {fullscreen && current.kind === "video" && (
          <VolumeControl
            volume={volume}
            muted={muted}
            onVolume={setVolume}
            onToggleMute={toggleMute}
            volumeLabel={STRINGS.foot.volume}
            muteLabel={STRINGS.foot.mute}
            unmuteLabel={STRINGS.foot.unmute}
          />
        )}

        {/* Solo cuando el visor ya ha dicho que no puede con la imagen.
            No es un "abrir con" genérico: es la única salida que queda
            para ese archivo, y sale únicamente en ese caso. */}
        {noPicture === current.path && copyStatus === "failed" && (
          <button
            type="button"
            className="cv-btn cv-out"
            onClick={() => {
              /* Si Windows no puede abrirlo tampoco, no se interrumpe a
                 nadie: el aviso que hay encima ya explica la situación. */
              void openInSystemPlayer(current.path).catch(() => {});
            }}
          >
            {STRINGS.viewer.playInWindows}
          </button>
        )}

        <button
          type="button"
          className="cv-btn cv-out"
          aria-pressed={fullscreen}
          onClick={() => setFullscreen(!fullscreen)}
        >
          {fullscreen ? STRINGS.viewer.exitFullscreen : STRINGS.viewer.fullscreen}
        </button>

        <button type="button" className="cv-btn cv-out" onClick={close}>
          {STRINGS.viewer.close}
        </button>
        </div>
      </div>
    </div>
  );
}
