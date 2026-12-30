/* La barra al pie. Arriba, de lado a lado, el tiempo entre sus dos saltos;
 * debajo, por parejas, el pomo y el paro, anterior y siguiente, y el volumen.
 * Es el reparto de WMP 8 y 9.
 *
 * No lleva fondo: la barra la dibuja la carcasa, porque su canto inferior
 * es el del marco. Aquí solo van los mandos.
 *
 * Los dos redondos de la esquina de WMP («elegir máscara» y «modo
 * compacto») no están a propósito: no hay máscaras, y del modo se encarga
 * la franja de título. */

import KeyPair from "../../ui/KeyPair";
import RoundKey from "../../ui/RoundKey";
import { formatDuration, STRINGS } from "../../strings";
import SeekBar, { type Film } from "./SeekBar";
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
    film: Film;
  };
  sound: Sound;
}

export default function TransportBar({ progress, files, playback, sound }: TransportControls & {
  /** 0–1, o `null` si no hay nada en curso. */
  progress: number | null;
}) {
  const playing = playback?.playing === true;
  return (
    <>
      <div className="transport-group" data-lead>
        <KeyPair>
          <RoundKey big glyph={playing ? "pause" : "play"} label={playing ? S.pause : S.play} onPress={playback?.toggle} />
          <RoundKey glyph="stop" label={S.stop} onPress={playback?.stop} />
        </KeyPair>
        <KeyPair>
          <RoundKey glyph="previous" label={S.previousFile} onPress={files?.previous} />
          <RoundKey glyph="next" label={S.nextFile} onPress={files?.next} />
        </KeyPair>
        <VolumeControl {...sound} />
      </div>

      {playback && playback.film.duration > 0 && <span className="transport-time">
        {formatDuration((progress ?? 0) * playback.film.duration)} / {formatDuration(playback.film.duration)}
      </span>}

      <div className="transport-context">
        <RoundKey className="seek-cap" glyph="rewind" label={S.rewind} onPress={playback?.rewind} />
        <SeekBar progress={progress ?? 0} seek={playback?.seek} film={playback?.film} />
        <RoundKey className="seek-cap" glyph="forward" label={S.forward} onPress={playback?.forward} />
      </div>
    </>
  );
}
