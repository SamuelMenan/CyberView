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
 * ═══════════════════════════════════════════════════════════════════════ */

export default function TransportBar({
  progress,
  readout,
  onPlay,
  playLabel,
  seekLabel,
  playing = false,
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
