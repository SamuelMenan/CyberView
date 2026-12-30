import "./VolumeControl.css";
import RoundKey from "../../ui/RoundKey";
import Slider from "../../ui/Slider";
import { STRINGS } from "../../strings";
import { VOLUME_STEP } from "../../utils/track";

export interface Sound {
  /** 0–1. */
  volume: number;
  muted: boolean;
  setVolume: (value: number) => void;
  toggleMute: () => void;
}

/** El altavoz y su barra. */
export default function VolumeControl({ volume, muted, setVolume, toggleMute }: Sound) {
  /* El icono habla de lo que se OYE: callado es callado, lo haya puesto el
   * botón o la barra a cero. El valor se recuerda para volver a él. */
  const silent = muted || volume === 0;
  return (
    <div className="volume"
      onWheel={({ deltaY }) => { if (deltaY !== 0) setVolume(volume + (deltaY < 0 ? VOLUME_STEP : -VOLUME_STEP)); }}>
      <RoundKey
        glyph={silent ? "muted" : "speaker"}
        label={silent ? STRINGS.foot.unmute : STRINGS.foot.mute}
        pressed={silent}
        onPress={toggleMute}
      />
      <Slider
        value={volume}
        shown={silent ? 0 : volume}
        label={STRINGS.foot.volume}
        step={VOLUME_STEP}
        vertical
        lever="wedge"
        className="volume-bar"
        onChange={setVolume}
      />
    </div>
  );
}
