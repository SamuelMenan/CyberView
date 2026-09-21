import { useCallback, useEffect, useMemo, useRef } from "react";

import "./ViewerView.css";

import { originalUrl } from "../services/media";
import { useLibrary } from "../store/library";
import { usePlayback } from "../store/playback";
import { useSelection } from "../store/selection";
import { useUi } from "../store/ui";
import { STRINGS } from "../strings";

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
 * Volumen y pantalla completa (`SPEC.md` §13). Los vídeos salieron
 * primero con los controles del navegador y ahora los lleva el
 * transporte del chasis, que es donde están en la referencia; lo que
 * falta de aquella lista son esos dos.
 * ═══════════════════════════════════════════════════════════════════════ */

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
  const video = useRef<HTMLVideoElement>(null);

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
      if (event.key === "Escape") {
        close();
        return;
      }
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
      /* Espacio reproduce y pausa, como en cualquier reproductor. Se
       * previene porque en un documento desplaza la página. */
      if (event.key === " ") {
        event.preventDefault();
        toggle();
      }
    };

    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close, step, toggle]);

  /* Sin nada que enseñar no hay visor. Pasa al borrarse la tarjeta con el
   * visor abierto, y quedarse en negro sería peor que volver. */
  useEffect(() => {
    if (current === undefined) setView("library");
  }, [current, setView]);

  if (current === undefined) return null;

  const src = originalUrl(current.path);

  return (
    <div className="viewer">
      <div className="viewer-frame">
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
            key={current.path}
            ref={video}
            className="viewer-media"
            src={src}
            autoPlay
            onPlay={() => report({ playing: true })}
            onPause={() => report({ playing: false })}
            onEnded={() => report({ playing: false })}
            onTimeUpdate={(event) => report({ position: event.currentTarget.currentTime })}
            onLoadedMetadata={(event) =>
              report({ duration: event.currentTarget.duration, position: 0 })
            }
            /* Un clic en la imagen reproduce y pausa: es lo que hace todo
               el mundo sin pensarlo, y el pomo está lejos, al pie. */
            onClick={toggle}
          />
        ) : (
          <img key={current.path} className="viewer-media" src={src} alt={current.fileName} />
        )}
      </div>

      {/* Los controles flotan SOBRE el escenario, no en una barra aparte:
          la barra le quitaría alto a la foto, que es lo único que esta
          pantalla tiene que enseñar. */}
      <div className="viewer-bar">
        <button
          type="button"
          className="cv-btn cv-out"
          onClick={() => step(-1)}
          disabled={reel.length < 2}
        >
          {STRINGS.viewer.previous}
        </button>

        <span className="viewer-name">{current.fileName}</span>
        <span className="viewer-count">
          {index + 1} / {reel.length}
        </span>

        <button
          type="button"
          className="cv-btn cv-out"
          onClick={() => step(1)}
          disabled={reel.length < 2}
        >
          {STRINGS.viewer.next}
        </button>

        <button type="button" className="cv-btn cv-out" onClick={close}>
          {STRINGS.viewer.close}
        </button>
      </div>
    </div>
  );
}
