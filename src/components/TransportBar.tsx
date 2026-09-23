import type { ReactNode } from "react";

import "./TransportBar.css";

import VolumeControl from "./VolumeControl";
import { fractionAt } from "../utils/track";

/* ═══════════════════════════════════════════════════════════════════════
 * TransportBar — la barra al pie del chasis.
 *
 * En la referencia es el transporte del reproductor: botón redondo, barra
 * de progreso segmentada en verde y un tiempo a la derecha.
 *
 * El mismo hueco sirve para tres cosas, y no es reciclaje perezoso: las
 * tres son "cuánto llevas de esto". Manda la que esté pasando —
 * reproducción, luego importación, luego escaneo — porque el pie dice qué
 * está haciendo el aparato AHORA.
 *
 * Con un vídeo abierto el pomo lo controla de verdad y la barra busca
 * dentro de él. Podría haberse dejado como decoración al 62 % fijo, que
 * es como estaba en la página de muestra, pero unos mandos que no mandan
 * son exactamente el tipo de adorno que este proyecto evita.
 *
 * No lleva fondo ni borde: la barra la PINTA `ShellFrame` como `<path>`,
 * porque su canto inferior es el perfil del marco desplazado y escribirlo
 * dos veces garantiza que las dos copias se separen. Esto solo coloca los
 * controles encima.
 *
 * # Los ocho mandos, y por qué ocho
 *
 * En `Windows-Media-Player-9.png` el pie tiene dos filas: `◀◀ barra ▶▶`
 * arriba, y play · paro · anterior · siguiente · altavoz · volumen abajo.
 * Aquí es **una sola fila**, así que los dos saltos se quedan flanqueando
 * la barra —que es la relación que tienen en la referencia— y el resto va
 * agrupado a la izquierda, con el pomo grande delante.
 *
 * Lo que NO se copia son los dos redondos de la esquina derecha: en WMP
 * son «elegir máscara» y «modo compacto». Aquí no hay máscaras, y del
 * modo se encarga la franja de título.
 *
 * **Anterior y siguiente son los importantes**, y no por parecerse más al
 * dibujo: pasan de ARCHIVO, así que son los únicos que valen mirando una
 * foto — que es lo que este programa hace casi todo el tiempo. Los demás
 * mandan sobre un vídeo y sin vídeo salen apagados.
 * ═══════════════════════════════════════════════════════════════════════ */

/* Los glifos se DIBUJAN, no se escriben.
 *
 * Mismo criterio que `LibraryRail`: `▶` y `◀◀` salen de una fuente
 * distinta en cada equipo, con una caja que no se puede centrar y un
 * tamaño que no se puede predecir. Rejilla de 16 y `currentColor`, para
 * que el glifo herede el color del botón —incluido el apagado. */
const GLYPHS: Record<string, ReactNode> = {
  /* Un cuadrado. Es el paro desde que existen los casetes. */
  stop: <rect x="4" y="4" width="8" height="8" />,
  /* Triángulo contra su tope: «hasta el principio de lo anterior». */
  previous: (
    <>
      <rect x="3.4" y="4" width="1.8" height="8" />
      <path d="M12.6 4 6.2 8l6.4 4z" />
    </>
  ),
  next: (
    <>
      <path d="M3.4 4 9.8 8l-6.4 4z" />
      <rect x="10.8" y="4" width="1.8" height="8" />
    </>
  ),
  /* Dos triángulos sin tope: el salto no llega a ninguna parte concreta,
   * solo corre. Es lo que los distingue de los de arriba de un vistazo. */
  rewind: (
    <>
      <path d="M7.7 4.4 2.2 8l5.5 3.6z" />
      <path d="M13.8 4.4 8.3 8l5.5 3.6z" />
    </>
  ),
  forward: (
    <>
      <path d="M2.2 4.4 7.7 8l-5.5 3.6z" />
      <path d="M8.3 4.4 13.8 8l-5.5 3.6z" />
    </>
  ),
};

/* Una tecla del transporte: redonda, con la misma carcasa que el pomo
 * grande y la mitad de tamaño, como en la referencia.
 *
 * Sin manejador sale deshabilitada, que es el patrón que este archivo ya
 * usaba para el pomo: un botón que no manda nada es la misma mentira que
 * un menú que no abre, y apagarlo lo dice sin fingir. */
function TransportKey({
  glyph,
  label,
  onPress,
}: {
  glyph: keyof typeof GLYPHS;
  label: string;
  onPress?: () => void;
}) {
  return (
    <button
      type="button"
      className="transport-key"
      title={label}
      aria-label={label}
      disabled={onPress === undefined}
      onClick={onPress}
    >
      <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        {GLYPHS[glyph]}
      </svg>
    </button>
  );
}

export default function TransportBar({
  progress,
  readout,
  onPlay,
  playLabel,
  seekLabel,
  playing = false,
  onStop,
  stopLabel,
  onPrevious,
  previousLabel,
  onNext,
  nextLabel,
  onRewind,
  rewindLabel,
  onForward,
  forwardLabel,
  onSeek,
  volume,
  muted = false,
  onVolume,
  onToggleMute,
  volumeLabel,
  muteLabel,
  unmuteLabel,
}: {
  /** 0–1, o `null` si no hay nada en curso. */
  progress: number | null;
  readout?: string;
  /** Sin manejador, el botón existe pero está deshabilitado. */
  onPlay?: () => void;
  playLabel: string;
  seekLabel: string;
  /** Reproduciendo: el pomo enseña la pausa. */
  playing?: boolean;
  /** Para y vuelve al principio. Solo con vídeo: sin él no para nada. */
  onStop?: () => void;
  stopLabel: string;
  /**
   * Pasar de ARCHIVO, no de pista.
   *
   * Los dos únicos que valen con una foto abierta, y por eso el pie los
   * recibe fuera de la rama del vídeo: dejarlos atados al reproductor los
   * mataría justo donde más falta hacen.
   */
  onPrevious?: () => void;
  previousLabel: string;
  onNext?: () => void;
  nextLabel: string;
  /** Saltar dentro del vídeo. Sin vídeo no significan nada. */
  onRewind?: () => void;
  rewindLabel: string;
  onForward?: () => void;
  forwardLabel: string;
  /** Sin manejador la barra solo informa, y no responde al clic. */
  onSeek?: (fraction: number) => void;
  /** 0–1. El mando solo sale con algo que reproducir: ver abajo. */
  volume?: number;
  muted?: boolean;
  onVolume?: (value: number) => void;
  onToggleMute?: () => void;
  volumeLabel: string;
  muteLabel: string;
  unmuteLabel: string;
}) {
  const pct = progress === null ? 0 : Math.round(Math.min(1, Math.max(0, progress)) * 100);

  const seekAt = (event: { clientX: number; currentTarget: HTMLElement }) => {
    if (onSeek === undefined) return;
    const at = fractionAt(event);
    if (at !== null) onSeek(at);
  };

  return (
    <>
      {/* El botón redondo. Quinta excepción al `border-radius: 0` que
          CLAUDE.md reconoce: la forma ES el significado del control.
          
          Sobresale por debajo de la barra —`margin-bottom` negativo—
          porque en la referencia se apoya en el tramo GRUESO del marco,
          que ShellFrame dibuja asomando bajo el tramo fino. No es un
          desalineado: es la pieza encajando en el hueco que el chasis le
          deja.
          
          Va deshabilitado mientras no haya reproductor: un botón de play
          que no reproduce nada sería la misma mentira que un menú que no
          abre. */}
      <button
        type="button"
        className="transport-btn"
        title={playLabel}
        aria-label={playLabel}
        disabled={onPlay === undefined}
        onClick={onPlay}
      >
        <i className={playing ? "transport-glyph is-pause" : "transport-glyph"} />
      </button>

      {/* El grupo de teclas, pegado al pomo y en el orden de la
          referencia: paro, anterior, siguiente. Van juntas porque las
          tres son «qué archivo suena», mientras que los saltos de más
          allá son «por dónde va». */}
      <TransportKey glyph="stop" label={stopLabel} onPress={onStop} />
      <TransportKey glyph="previous" label={previousLabel} onPress={onPrevious} />
      <TransportKey glyph="next" label={nextLabel} onPress={onNext} />

      {/* Los dos saltos flanquean la barra, que es la posición que tienen
          en la fila de arriba de la referencia. Puestos junto a anterior
          y siguiente se leerían como cuatro botones de lo mismo. */}
      <TransportKey glyph="rewind" label={rewindLabel} onPress={onRewind} />

      {/* Con vídeo la barra es un mando, así que deja de ser un `div` y
          pasa a ser un `slider` de verdad: enfocable, con flechas, y con
          los valores que un lector de pantalla necesita. Sin vídeo vuelve
          a ser lo que era — una lectura— y no se puede enfocar, porque un
          control que no controla nada en el camino del tabulador es un
          callejón sin salida. */}
      <div
        className="cv-progress cv-in"
        role={onSeek ? "slider" : undefined}
        tabIndex={onSeek ? 0 : undefined}
        aria-label={onSeek ? seekLabel : undefined}
        aria-valuemin={onSeek ? 0 : undefined}
        aria-valuemax={onSeek ? 100 : undefined}
        aria-valuenow={onSeek ? pct : undefined}
        onClick={onSeek ? seekAt : undefined}
        onKeyDown={
          onSeek
            ? (event) => {
                const step = event.key === "ArrowRight" ? 0.02 : event.key === "ArrowLeft" ? -0.02 : 0;
                if (step === 0) return;
                event.preventDefault();
                onSeek((progress ?? 0) + step);
              }
            : undefined
        }
      >
        <div className="cv-progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <TransportKey glyph="forward" label={forwardLabel} onPress={onForward} />

      {readout !== undefined && <span className="transport-time">{readout}</span>}

      {/* El volumen solo aparece con un vídeo abierto, y no por ahorrar
          píxeles: el pie es de tres inquilinos —reproducción, copia,
          escaneo— y un mando de volumen junto a una barra que cuenta
          archivos copiados diría que se puede bajar el volumen de una
          importación. El pomo se queda siempre porque es la seña del
          transporte; el altavoz no lo es. */}
      {volume !== undefined && onVolume !== undefined && onToggleMute !== undefined && (
        <VolumeControl
          volume={volume}
          muted={muted}
          onVolume={onVolume}
          onToggleMute={onToggleMute}
          volumeLabel={volumeLabel}
          muteLabel={muteLabel}
          unmuteLabel={unmuteLabel}
        />
      )}
    </>
  );
}
