import "./VolumeControl.css";
import "../../ui/TransportKeys.css";
import MediaGlyph from "../../ui/MediaGlyph";

import { clampFraction, fractionAt, VOLUME_STEP } from "../../utils/track";

/* ═══════════════════════════════════════════════════════════════════════
 * VolumeControl — el altavoz y su barra.
 *
 * En el transporte de CyberView va junto al grupo de archivo, justo después
 * de Siguiente. Así queda a mano mientras el bloque de búsqueda se desplaza
 * hacia la derecha.
 *
 * # Por qué es un componente y no marcado dentro de TransportBar
 *
 * Porque sale en dos sitios: en el pie del chasis, y en la barra flotante
 * del visor cuando está a pantalla completa —ahí el chasis no se ve, así
 * que el mando del pie tampoco—. Son dos posiciones de la MISMA pieza; con
 * dos copias del marcado, la segunda se queda atrás a la primera de
 * cambio.
 *
 * # Por qué reutiliza `.cv-progress`
 *
 * Porque un mando de volumen segmentado en verde es, literalmente, un
 * medidor de nivel: la misma pieza dice lo mismo. Lo único propio es el
 * ancho, que aquí es corto — esto no compite con la barra de búsqueda.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function VolumeControl({
  volume,
  muted,
  onVolume,
  onToggleMute,
  volumeLabel,
  muteLabel,
  unmuteLabel,
}: {
  /** 0–1. */
  volume: number;
  muted: boolean;
  onVolume: (value: number) => void;
  onToggleMute: () => void;
  volumeLabel: string;
  /** Los dos rótulos, porque el botón dice lo que VA a hacer. */
  muteLabel: string;
  unmuteLabel: string;
}) {
  /* Callado es callado, lo haya puesto el botón o el propio mando en el
   * cero. El icono habla de lo que se OYE, no de qué bandera está
   * levantada. */
  const silent = muted || volume === 0;
  const pct = Math.round(clampFraction(volume) * 100);
  const label = silent ? unmuteLabel : muteLabel;

  return (
    <div className="volume" data-lead>
      <button
        type="button"
        className="transport-key volume-mute"
        title={label}
        aria-label={label}
        aria-pressed={silent}
        onClick={onToggleMute}
      >
        <MediaGlyph name={silent ? "muted" : "speaker"} />
      </button>

      {/* Mismo trato que la barra de búsqueda: es un mando de verdad, así
          que es `slider`, se enfoca y responde a las flechas. */}
      <div
        className="cv-progress cv-in volume-bar"
        role="slider"
        tabIndex={0}
        aria-label={volumeLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        onClick={(event) => {
          const at = fractionAt(event);
          if (at !== null) onVolume(at);
        }}
        onKeyDown={(event) => {
          const step =
            event.key === "ArrowRight" || event.key === "ArrowUp"
              ? VOLUME_STEP
              : event.key === "ArrowLeft" || event.key === "ArrowDown"
                ? -VOLUME_STEP
                : 0;
          if (step === 0) return;
          event.preventDefault();
          onVolume(volume + step);
        }}
      >
        {/* Mudo es la barra a cero, no la barra llena y un icono tachado:
            el mando tiene que decir lo mismo que el altavoz. El valor se
            recuerda, así que al volver suena donde estaba. */}
        <div className="cv-progress-fill" style={{ width: `${silent ? 0 : pct}%` }} />
      </div>
    </div>
  );
}
