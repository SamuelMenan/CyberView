import { useLayoutEffect, useRef } from "react";
import { useLeave } from "../../ui/useLeave";
import { play } from "../../utils/motion";
import { useNotice } from "../../store/notice";
import { STRINGS } from "../../strings";
import "./Notice.css";

/** Avisos de operaciones iniciadas fuera de la vista activa. */
export default function Notice() {
  const error = useNotice(s => s.error);
  return error && <Banner message={error.message} />;
}

const ABOVE: Keyframe = { transform: "translateY(-100%)", clipPath: "inset(100% 0 0 0)" };
const SHOWN: Keyframe = { transform: "none", clipPath: "inset(0% 0 0 0)" };

function Banner({ message }: { message: string }) {
  const dismiss = useNotice(s => s.dismiss);
  const banner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (banner.current) play(banner.current, [ABOVE, SHOWN], "press"); }, []);
  useLeave(banner, { host: (element) => element.parentElement, frames: [SHOWN, ABOVE], spring: "move" });
  return (
    <div className="shell-notice cv-in" role="alert" ref={banner}>
      <span className="cv-err">{message}</span>
      <button type="button" className="cv-btn cv-out" onClick={dismiss}>
        {STRINGS.common.dismiss}
      </button>
    </div>
  );
}
