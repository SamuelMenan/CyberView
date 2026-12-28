import { useLayoutEffect, useRef, type ReactNode } from "react";
import { play } from "../../utils/motion";
import type { ExifData, MediaMeta, MetaLabels } from "../../types/metadata";
import { STRINGS } from "../../strings";

function Pair({ label, value }: { label: string; value?: string | null }) {
  return value ? <div className="photo-detail-row"><dt>{label}</dt><dd>{value}</dd></div> : null;
}

/** File, capture and exposure data stay attached to the selected photograph. */
export default function PhotoDetails({ meta, labels, fields, children }: {
  /** Al final, debajo de los datos. */
  children?: ReactNode;
  meta: MediaMeta;
  labels: MetaLabels;
  fields: NonNullable<ExifData["fields"]>;
}) {
  const field = (tag: string) => fields.find((entry) => entry.tag === tag)?.value;
  const shooting = [
    [STRINGS.meta.lens, field("LensModel")],
    [STRINGS.meta.focalEquivalent, field("FocalLengthIn35mmFilm")],
    [STRINGS.meta.compensation, field("ExposureBiasValue")],
    [STRINGS.meta.whiteBalance, field("WhiteBalance")],
    [STRINGS.meta.metering, field("MeteringMode")],
    [STRINGS.meta.flash, field("Flash")],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  /* Los datos nuevos entran con un fundido, a la vez que su foto. */
  const video = [
    [STRINGS.meta.duration, field("Duration")],
    [STRINGS.meta.frameRate, field("FrameRate")],
    [STRINGS.meta.codec, field("Codec")],
    [STRINGS.meta.bitrate, field("Bitrate")],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  const details = useRef<HTMLDivElement>(null);
  const shown = [meta.date, meta.time, meta.iso, meta.shutter, meta.resolution, meta.fileSize].join("|");
  useLayoutEffect(() => {
    if (details.current) play(details.current, [{ opacity: 0 }, { opacity: 1 }], "move");
  }, [shown]);
  return (
    <div className="side-details" ref={details}>
      {[meta.iso, meta.shutter, meta.aperture, meta.focal].some(Boolean) && (
        <section>
          <h3 className="photo-detail-title">{STRINGS.meta.exposure}</h3>
          <dl className="photo-detail-list cv-well cv-in">
            <Pair label={labels.iso} value={meta.iso} />
            <Pair label={labels.shutter} value={meta.shutter} />
            <Pair label={labels.aperture} value={meta.aperture} />
            <Pair label={labels.focal} value={field("FocalLength") ?? meta.focal} />
          </dl>
        </section>
      )}
      {(meta.date || meta.resolution || shooting.length > 0) && (
        <section>
          <h3 className="photo-detail-title">{STRINGS.meta.capture}</h3>
          <dl className="photo-detail-list cv-well cv-in">
            <Pair label={labels.date} value={[meta.date, meta.time].filter(Boolean).join(" · ")} />
            <Pair label={labels.resolution} value={[meta.resolution, meta.megapixels].filter(Boolean).join(" · ")} />
            {shooting.map(([label, value]) => (
              <Pair key={label} label={label} value={value} />
            ))}
          </dl>
        </section>
      )}
      {video.length > 0 && (
        <section>
          <h3 className="photo-detail-title">{STRINGS.meta.video}</h3>
          <dl className="photo-detail-list cv-well cv-in">
            {video.map(([label, value]) => <Pair key={label} label={label} value={value} />)}
          </dl>
        </section>
      )}
      {children}
    </div>
  );
}
