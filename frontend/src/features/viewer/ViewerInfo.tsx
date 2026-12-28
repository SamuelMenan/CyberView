import { useLayoutEffect, useRef } from "react";
import { useLeave } from "../../ui/useLeave";
import { play } from "../../utils/motion";
import { useMetadata } from "../shared/useMetadata";
import { STRINGS, formatSize } from "../../strings";
import type { MediaItem } from "../../types/media";

const ASIDE: Keyframe = { opacity: 0, transform: "translateX(12%)" };
const SHOWN: Keyframe = { opacity: 1, transform: "none" };

export default function ViewerInfo({ item }: { item: MediaItem }) {
  const { meta } = useMetadata(item);
  const values = [meta.model, meta.resolution, [meta.date, meta.time].filter(Boolean).join(" "),
    [meta.iso ? `${STRINGS.meta.iso} ${meta.iso}` : null, meta.shutter, meta.aperture, meta.focal].filter(Boolean).join(" · "), formatSize(item.size)].filter(Boolean);
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => { if (panel.current) play(panel.current, [ASIDE, SHOWN], "move"); }, []);
  useLeave(panel, { host: (element) => element.parentElement, frames: [SHOWN, ASIDE], spring: "move" });
  return <aside ref={panel} className="viewer-info viewer-chrome" aria-label={STRINGS.viewer.info}>
    {values.map((value, index) => <div key={index}>{value}</div>)}
  </aside>;
}
