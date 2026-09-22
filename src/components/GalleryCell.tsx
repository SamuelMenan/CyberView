import type { CSSProperties } from "react";
import "./GalleryCell.css";

import VideoThumb from "./VideoThumb";

/* ═══════════════════════════════════════════════════════════════════════
 * GalleryCell — la celda de la galería (PLAN §5.6, SPEC §10).
 *
 * NO es temporal: StyleSample se borra en la sesión 5, esto se queda.
 * Presentación pura — no llama a invoke(), no lee strings.ts, y todos sus
 * textos entran por props para que la sesión 5 los enchufe a strings.ts
 * sin tocar el componente.
 *
 * Dos decisiones que condicionan la sesión 5
 * ──────────────────────────────────────────
 * 1. SIN ESTADO INTERNO. La galería se va a virtualizar con
 *    @tanstack/react-virtual (PLAN §4), y una celda que recuerda algo se
 *    lo deja olvidado al reciclarse la fila.
 * 2. ALTURA PREDECIBLE. Sale de `size` y nada más: miniatura cuadrada más
 *    una fila de etiqueta de altura fija. El virtualizador necesita poder
 *    calcularla sin medir, y por eso la etiqueta es UNA fila y no crece
 *    aunque el nombre sea largo.
 * ═══════════════════════════════════════════════════════════════════════ */

export type CellKind = "photo" | "video";
export type CellState = "idle" | "selected" | "loading";
export type CellSize = "sm" | "md" | "lg";

/* El nombre se recorta POR EL MEDIO, no por el final.
 *
 * `DSC01234.JPG` y `DSC01234.MP4` se distinguen por lo último, así que un
 * ellipsis de cola (`DSC0123…`) borra justo el dato que importa. CSS no
 * sabe recortar por el medio, así que se parte en dos: la cabeza encoge y
 * la cola no. Se corta por el ÚLTIMO punto — los nombres de cámara no
 * llevan más de uno, pero un archivo renombrado a mano sí puede. */
function splitName(name: string): [string, string] {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return [name, ""];
  return [name.slice(0, dot), name.slice(dot)];
}

export default function GalleryCell({
  name,
  meta,
  kind = "photo",
  state = "idle",
  duration,
  size = "md",
  src,
  poster,
  onSelect,
  onOpen,
}: {
  name: string;
  meta?: string;
  kind?: CellKind;
  state?: CellState;
  duration?: string;
  size?: CellSize;
  src?: string;
  /**
   * El ORIGINAL, solo para un vídeo: el segundo nivel de su cascada de
   * miniatura. Entra como URL ya hecha, igual que `src`, porque esta
   * celda no sabe de servicios ni de protocolos — ver la cabecera.
   */
  poster?: string;
  /* Presentación pura, también aquí: la celda avisa de que la han
   * elegido y no sabe qué significa eso. */
  onSelect?: () => void;
  /* Abrir es otra cosa que elegir, y por eso es otra prop: en la
   * referencia un clic marca y un doble clic entra, como en cualquier
   * explorador de 2004. */
  onOpen?: () => void;
}) {
  const [head, tail] = splitName(name);
  const classes = ["cell", `is-${size}`];
  if (state === "selected") classes.push("is-selected");
  if (state === "loading") classes.push("is-loading");

  return (
    <figure
      className={classes.join(" ")}
      style={{ "--cell-thumb": `var(--cv-thumb-${size})` } as CSSProperties}
      tabIndex={0}
      aria-current={state === "selected" ? "true" : undefined}
      onClick={onSelect}
      onDoubleClick={onOpen}
      /* La celda ya era enfocable, así que tiene que responder al teclado
       * o el foco lleva a un sitio donde no se puede hacer nada. Espacio
       * además se previene: en un elemento enfocable desplaza la página.
       *
       * Enter ABRE y espacio elige, que es el reparto de Windows desde
       * siempre. Antes los dos elegían, y entonces desde el teclado no
       * había forma de entrar en una foto. */
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          onSelect?.();
          onOpen?.();
          return;
        }
        if (event.key !== " ") return;
        event.preventDefault();
        onSelect?.();
      }}
    >
      <div className="cell-well cv-in">
        {/* alt vacío a propósito: el nombre ya está en el figcaption, que
            es lo que da el nombre accesible. Con alt={name} un lector de
            pantalla leería el archivo dos veces por celda.

            El vídeo no pasa por `<img>`: no hay miniatura que pedir, así
            que la pantallita la pinta el propio archivo parado en un
            fotograma. Ver `VideoPoster`. */}
        {src && state !== "loading" ? (
          kind === "video" && poster !== undefined ? (
            /* `key` con la ruta: el estado de la cascada vive dentro de
               `VideoThumb`, y al reciclar la celda tiene que empezar otra
               vez por el hermano en vez de heredar el nivel al que llegó
               el archivo anterior. */
            <VideoThumb key={src} thumb={src} original={poster} label={tail.slice(1).toUpperCase()} />
          ) : (
            <img src={src} alt="" />
          )
        ) : null}

        {kind === "video" ? (
          <div className="cell-band">
            {/* El triángulo se dibuja con bordes. El glifo ▶ sale de un
                tamaño distinto en cada fuente de la pila y aquí tiene que
                caber en una banda de 12du. */}
            <i className="cell-play" />
            {duration ? <span className="cell-dur">{duration}</span> : null}
          </div>
        ) : null}
      </div>

      <figcaption className="cell-label">
        <span className="cell-name">
          <span className="cell-name-head">{head}</span>
          <span className="cell-name-tail">{tail}</span>
        </span>
        {meta ? <span className="cell-meta">{meta}</span> : null}
      </figcaption>
    </figure>
  );
}
