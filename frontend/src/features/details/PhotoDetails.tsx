import type { ReactNode } from "react";
import type { ExifData, MediaMeta, MetaLabels } from "../../types/metadata";
import { formatBitrate, formatDuration, formatFrameRate, STRINGS } from "../../strings";

export function Pair({ label, value }: { label: string; value?: string | null }) {
  return value ? <div className="photo-detail-row"><dt>{label}</dt><dd>{value}</dd></div> : null;
}

/** Los datos de la foto elegida, con lo que se mira siempre a la vista. */
export default function PhotoDetails({ meta, labels, fields, waiting, children }: {
  /** El histograma, detrás de los datos principales. */
  children?: ReactNode;
  meta: MediaMeta;
  labels: MetaLabels;
  fields: NonNullable<ExifData["fields"]>;
  /** Los datos son de la foto anterior: guardan el sitio, sin leerse. */
  waiting: boolean;
}) {
  const field = (tag: string) => fields.find((entry) => entry.tag === tag)?.value;
  /** Las medidas del vídeo llegan en crudo. */
  const measure = (tag: string, format: (value: number) => string) => {
    const value = Number(field(tag));
    return value > 0 ? format(value) : undefined;
  };
  const duration = measure("Duration", formatDuration);
  const readings = duration !== undefined ? [
    [STRINGS.meta.duration, duration],
    [STRINGS.meta.frameRate, measure("FrameRate", formatFrameRate)],
    [STRINGS.meta.bitrate, measure("Bitrate", formatBitrate)],
    [STRINGS.meta.codec, field("Codec")],
  ] : [
    [labels.shutter, meta.shutter],
    [labels.aperture, meta.aperture],
    [labels.iso, meta.iso],
    [labels.focal, field("FocalLength") ?? meta.focal],
  ];
  const more = [
    [STRINGS.meta.lens, field("LensModel")],
    [STRINGS.meta.focalEquivalent, field("FocalLengthIn35mmFilm")],
    [STRINGS.meta.compensation, field("ExposureBiasValue")],
    [STRINGS.meta.whiteBalance, field("WhiteBalance")],
    [STRINGS.meta.metering, field("MeteringMode")],
    [STRINGS.meta.flash, field("Flash")],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  return (
    <div className="side-details" data-waiting={waiting || undefined}>
      <div className="side-main">
        {readings.some(([, value]) => value) && (
          <dl className="photo-detail-list side-exposure" aria-label={duration === undefined ? STRINGS.meta.exposure : STRINGS.meta.video}>
            {readings.map(([label, value]) => <Pair key={label} label={label!} value={value} />)}
          </dl>
        )}
        {(meta.date || meta.resolution) && (
          <dl className="photo-detail-list" aria-label={STRINGS.meta.capture}>
            <Pair label={labels.date} value={[meta.date, meta.time].filter(Boolean).join(" · ")} />
            <Pair label={labels.resolution} value={[meta.resolution, duration === undefined && meta.megapixels].filter(Boolean).join(" · ")} />
          </dl>
        )}
        {children}
      </div>
      {more.length > 0 && (
        <dl className="photo-detail-list side-more">
          {more.map(([label, value]) => <Pair key={label} label={label} value={value} />)}
        </dl>
      )}
    </div>
  );
}
