/* La barra al pie: pomo, paro, anterior y siguiente a la izquierda; los
 * dos saltos flanquean la barra de progreso, como en la referencia.
 *
 * No lleva fondo: la barra la dibuja la carcasa, porque su canto inferior
 * es el del marco. Aquí solo van los mandos.
 *
 * Los dos redondos de la esquina de WMP («elegir máscara» y «modo
 * compacto») no están a propósito: no hay máscaras, y del modo se encarga
 * la franja de título. */

import RoundKey from "../../ui/RoundKey";
import Slider from "../../ui/Slider";
import { STRINGS } from "../../strings";
import VolumeControl, { type Sound } from "./VolumeControl";

const S = STRINGS.foot;

export interface TransportControls {
  /** Pasar de ARCHIVO, no de pista: vale también con una foto. */
  files?: { previous: () => void; next: () => void };
  /** Solo con un vídeo delante. */
  playback?: {
    playing: boolean;
    toggle: () => void;
    /** Para y vuelve al principio. */
    stop: () => void;
    rewind: () => void;
    forward: () => void;
    seek: (fraction: number) => void;
    /** Qué momento hay en ese punto de la barra. */
    timeAt: (fraction: number) => string;
  };
  sound?: Sound;
}

export default function TransportBar({ progress, files, playback, sound }: TransportControls & {
  /** 0–1, o `null` si no hay nada en curso. */
  progress: number | null;
}) {
  const playing = playback?.playing === true;
  return (
    <>
      <div className="transport-group" data-lead>
        <RoundKey big glyph={playing ? "pause" : "play"} label={playing ? S.pause : S.play} onPress={playback?.toggle} />
        <RoundKey glyph="stop" label={S.stop} onPress={playback?.stop} />
        <RoundKey glyph="previous" label={S.previousFile} onPress={files?.previous} />
        <RoundKey glyph="next" label={S.nextFile} onPress={files?.next} />
      </div>

      {sound && <VolumeControl {...sound} />}

      <div className="transport-context">
        <RoundKey glyph="rewind" label={S.rewind} onPress={playback?.rewind} />
        <Slider value={progress ?? 0} label={S.seek} onChange={playback?.seek} hint={playback?.timeAt} className="transport-seek" />
        <RoundKey glyph="forward" label={S.forward} onPress={playback?.forward} />
      </div>
    </>
  );
}
