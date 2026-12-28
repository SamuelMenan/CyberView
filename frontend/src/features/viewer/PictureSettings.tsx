import { useLayoutEffect, useRef } from "react";

import "./PictureSettings.css";
import { usePicture } from "../../store/picture";
import { useUi } from "../../store/ui";
import { STRINGS } from "../../strings";
import { useLeave } from "../../ui/useLeave";
import { play } from "../../utils/motion";
import { isNeutral, NEUTRAL, type Picture } from "../../utils/picture";

const S = STRINGS.picture;
const CONTROLS = Object.keys(NEUTRAL) as (keyof Picture)[];
const BELOW: Keyframe = { opacity: 0, transform: "translateY(16%)" };
const SHOWN: Keyframe = { opacity: 1, transform: "none" };

/** El ajuste de imagen de WMP 9: cuatro deslizadores y un botón de volver. */
export default function PictureSettings() {
  const { picture, change, reset } = usePicture();
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => { if (panel.current) play(panel.current, [BELOW, SHOWN], "move"); }, []);
  useLeave(panel, { host: (element) => element.parentElement, frames: [SHOWN, BELOW], spring: "move" });

  return (
    <section ref={panel} className="picture viewer-chrome cv-in" aria-label={S.title} title={S.hint}>
      {CONTROLS.map((name) => (
        <label key={name} className="picture-row">
          <span className="picture-name">{S[name]}</span>
          <input type="range" className="picture-range" min={-100} max={100} value={Math.round(picture[name] * 100)}
            onChange={(event) => change({ [name]: Number(event.target.value) / 100 })}
            onDoubleClick={() => change({ [name]: 0 })} />
          <output className="picture-value">{Math.round(picture[name] * 100)}</output>
        </label>
      ))}
      <div className="picture-foot">
        <button type="button" className="cv-btn cv-out" onClick={reset} disabled={isNeutral(picture)}>{S.reset}</button>
        <button type="button" className="cv-btn cv-out" onClick={() => useUi.getState().setPictureVisible(false)}>{S.close}</button>
      </div>
    </section>
  );
}
