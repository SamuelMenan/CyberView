import MediaGlyph, { type MediaGlyphName } from "../../ui/MediaGlyph";

import "../../ui/TransportKeys.css";

import VolumeControl from "./VolumeControl";
import { fractionAt } from "../../utils/track";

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
 * No lleva fondo ni borde: la barra la PINTA `CasingSurface` como `<path>`,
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
  glyph: MediaGlyphName;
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
      <MediaGlyph name={glyph} />
    </button>
  );
}

export default function TransportBar({
  progress,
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
      <div className="transport-group" data-lead>
      <button
        type="button"
        className="transport-btn"
        title={playLabel}
        aria-label={playLabel}
        disabled={onPlay === undefined}
        onClick={onPlay}
      >
        <MediaGlyph name={playing ? "pause" : "play"} />
      </button>

      {/* El grupo de teclas, pegado al pomo y en el orden de la
          referencia: paro, anterior, siguiente. Van juntas porque las
          tres son «qué archivo suena», mientras que los saltos de más
          allá son «por dónde va». */}
      <TransportKey glyph="stop" label={stopLabel} onPress={onStop} />
      <TransportKey glyph="previous" label={previousLabel} onPress={onPrevious} />
      <TransportKey glyph="next" label={nextLabel} onPress={onNext} />
      </div>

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

      <div className="transport-context">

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
        data-fills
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

      </div>
    </>
  );
}
