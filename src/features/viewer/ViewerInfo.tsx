import { useMetadata } from "../../hooks/useMetadata";
import { STRINGS, formatSize } from "../../strings";
import type { MediaItem } from "../../types/media";

export default function ViewerInfo({ item }: { item: MediaItem }) {
  const { meta } = useMetadata(item);
  const values = [meta.model, meta.resolution, [meta.date, meta.time].filter(Boolean).join(" "),
    [meta.iso ? `${STRINGS.meta.iso} ${meta.iso}` : null, meta.shutter, meta.aperture, meta.focal].filter(Boolean).join(" · "), formatSize(item.size)].filter(Boolean);
  return <aside className="viewer-info viewer-chrome" aria-label={STRINGS.viewer.info}>
    {values.map((value, index) => <div key={index}>{value}</div>)}
  </aside>;
}
