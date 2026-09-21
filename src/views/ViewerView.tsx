import { useCallback, useEffect, useMemo } from "react";

import "./ViewerView.css";

import { originalUrl } from "../services/media";
import { useLibrary } from "../store/library";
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
 * Y los vídeos salen con los controles del navegador. Es feo contra este
 * chasis y está dicho en voz alta en vez de escondido: un reproductor
 * nuestro es `SPEC.md` §13 entero, y entre un vídeo que se ve con
 * controles ajenos y un vídeo que no se ve, el SPEC ya eligió — "nothing
 * blocks".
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

  const close = useCallback(() => setView("library"), [setView]);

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
      }
    };

    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close, step]);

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
          /* `key` con la ruta: sin él, React reutiliza el mismo elemento
           * al pasar de vídeo y Chromium se queda con el anterior
           * cargado, reproduciendo el sonido del que ya no se ve. */
          <video key={current.path} className="viewer-media" src={src} controls autoPlay />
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
