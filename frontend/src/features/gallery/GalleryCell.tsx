import { memo, type SyntheticEvent } from "react";
import "./GalleryCell.css";

import VideoThumb from "../shared/VideoThumb";
import { STRINGS } from "../../strings";
import { Stars } from "../../ui/Stars";

/* ═══════════════════════════════════════════════════════════════════════
 * GalleryCell — la celda de la galería (PLAN §5.6, SPEC §10).
 *
 * NO es temporal: StyleSample se borra en la sesión 5, esto se queda.
 * Presentación pura: no sabe de servicios ni de estados.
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
/** Con qué tecla se pulsó: Ctrl añade, Mayúsculas estira. */
export type Reach = "one" | "add" | "range";
export type CellState = "idle" | "selected" | "loading";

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

/** Una celda que se va y vuelve enseguida puede heredar la petición que ya se
 * había dado por perdida. Se pide otra vez, y solo una. */
function askAgain({ currentTarget: image }: SyntheticEvent<HTMLImageElement>): void {
  if (image.dataset.again === image.src) return;
  image.src = image.dataset.again = `${image.src}&again`;
}

function GalleryCell({
  name,
  meta,
  kind = "photo",
  state = "idle",
  duration,
  src,
  preview,
  copy,
  poster,
  id,
  chosen = false,
  rating = 0,
  imported = false,
  turns = 0,
  onSelect,
  onOpen,
  onCarry,
}: {
  name: string;
  meta?: string;
  kind?: CellKind;
  state?: CellState;
  duration?: string;
  src?: string;
  /**
   * La vista previa del EXIF, si el archivo la tiene. Se dibuja debajo de
   * `src` y se ve hasta que aquella carga. Ver el marcado.
   */
  preview?: string;
  /** La copia mediana de dentro de la foto: tapa a `preview` hasta que llega `src`. */
  copy?: string;
  /**
   * El ORIGINAL, solo para un vídeo: el segundo nivel de su cascada de
   * miniatura. Entra como URL ya hecha, igual que `src`, porque esta
   * celda no sabe de servicios ni de protocolos — ver la cabecera.
   */
  poster?: string;
  /* Presentación pura, también aquí: la celda avisa de que la han
   * elegido y no sabe qué significa eso. */
  /**
   * El identificador del archivo, que se devuelve en los callbacks.
   *
   * Está para que quien dibuja la cuadrícula pueda pasar la MISMA función
   * a las cuatrocientas celdas en vez de crear una por celda y por render.
   * Sin eso, `memo` no sirve de nada: el prop cambia de identidad en cada
   * fotograma de un scroll y la celda se repinta igual.
   */
  id?: string;
  /** Uno de varios elegidos, sin ser el que está delante. */
  chosen?: boolean;
  rating?: number;
  imported?: boolean;
  /** Cuartos de vuelta con los que se enseña. */
  turns?: number;
  onSelect?: (id: string, reach: Reach) => void;
  /* Abrir es otra cosa que elegir, y por eso es otra prop: en la
   * referencia un clic marca y un doble clic entra, como en cualquier
   * explorador de 2004. */
  onOpen?: (id: string) => void;
  /** Se la llevan arrastrando fuera de la ventana. */
  onCarry?: (id: string) => void;
}) {
  const [head, tail] = splitName(name);
  const classes = ["cell"];
  if (state === "selected" || chosen) classes.push("is-selected");

  return (
    <figure
      className={classes.join(" ")}
      data-id={id}
      tabIndex={0}
      role="button"
      aria-label={name}
      aria-pressed={state === "selected"}
      onClick={({ ctrlKey, metaKey, shiftKey }) => onSelect?.(id ?? "", shiftKey ? "range" : ctrlKey || metaKey ? "add" : "one")}
      onDoubleClick={() => onOpen?.(id ?? "")}
      draggable={onCarry !== undefined}
      /* El del navegador no lleva rutas: se para, y sigue el de Windows. */
      onDragStart={(event) => { event.preventDefault(); onCarry?.(id ?? ""); }}
      /* La celda ya era enfocable, así que tiene que responder al teclado
       * o el foco lleva a un sitio donde no se puede hacer nada. Espacio
       * además se previene: en un elemento enfocable desplaza la página.
       *
       * Los dos ABREN: Espacio es el vistazo rápido, y en el visor vuelve.
       * Elegir ya lo hacen las flechas. */
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (event.repeat) return;
        onSelect?.(id ?? "", "one");
        onOpen?.(id ?? "");
      }}
    >
      <div className="cell-well cv-in" data-turns={turns || undefined}>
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
            /* Tres capas, y **sin estado**, que es lo que permite que la
               celda se siga reciclando sin recordar nada.

               Debajo la vista previa del EXIF, que llega en un
               milisegundo y se ve borrosa; encima la copia mediana, ya
               nítida; encima la miniatura de verdad. Mientras una
               no ha cargado no pinta nada —un `<img>` sin contenido y con
               `alt` vacío es una caja vacía— así que se ve la de abajo.
               Cuando llega, la tapa. Sin transición: `VISUAL.md` es
               explícito sobre no añadir efectos, y un cambio seco es más
               honesto que un fundido que finge que no ha cambiado nada.

               `decoding="async"` importa más de lo que parece: sin él el
               navegador decodifica la miniatura en el hilo principal, que
               es el que está pintando la cuadrícula. */
            <>
              {preview !== undefined && (
                <img className="cell-preview" src={preview} alt="" decoding="async" />
              )}
              {copy !== undefined && (
                <img className="cell-sharp" src={copy} alt="" decoding="async" />
              )}
              <img className="cell-shot" src={src} alt="" decoding="async" onError={askAgain} />
            </>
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
        {rating > 0 && <span className="cell-stars"><Stars value={rating} /></span>}
        {imported && <svg className="cell-done" viewBox="0 0 12 12" role="img" aria-label={STRINGS.gallery.imported}>
          <path d="M1.5 6.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>}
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

/* Memoizada, y esto es lo que hace que desplazarse no cueste.
 *
 * `LibraryView` se re-renderiza en cada tick del virtualizador —o sea en
 * cada fotograma de un scroll— y también en cada clic, porque está
 * suscrito a `selectedId`. Sin `memo`, las cuatrocientas celdas montadas
 * volvían a renderizarse entero cada vez, aunque de todas ellas cambiara
 * el `state` de una sola.
 *
 * Todos los props son primitivos salvo los dos callbacks, y por eso
 * reciben el `id` en vez de cerrar sobre él: así el padre pasa la misma
 * función a todas las celdas y `memo` puede hacer su trabajo. Una flecha
 * en línea habría sido un prop nuevo por celda y por fotograma.
 */
export default memo(GalleryCell);
