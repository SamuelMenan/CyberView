import { useWindow } from "../../store/window";
import RoundKey from "../../ui/RoundKey";
import { STRINGS, formatResolution } from "../../strings";
import BarKey from "./BarKey";
import type { Size } from "./geometry";
import type { useZoom } from "./useZoom";

const S = STRINGS.viewer;
const STOPS = [25, 50, 100, 200, 400, 800, 1600];

/** Los mandos de la foto. Apagados hasta que la foto se ve. */
export default function PhotoTools({ zoom, ready, size }: {
  zoom: ReturnType<typeof useZoom>; ready: boolean; size: Size;
}) {
  const fullscreen = useWindow((s) => s.fullscreen);
  const when = (action: () => void) => (ready ? action : undefined);
  /* El porcentaje de la rueda no cae en un paso: se añade a la lista para
   * que el campo pueda decirlo. */
  const stops = [...new Set(zoom.fitted ? STOPS : [...STOPS, zoom.percent])].sort((a, b) => a - b);
  const field = (
    <select className={fullscreen ? "full-bar-zoom" : "photo-zoom cv-in"} aria-label={S.zoom} disabled={!ready}
      value={zoom.fitted ? "fit" : String(zoom.percent)}
      onChange={(event) => (event.target.value === "fit" ? zoom.fitToView() : zoom.zoomTo(Number(event.target.value)))}>
      <option value="fit">{S.fit}</option>
      {stops.map((value) => <option key={value} value={value}>{value}%</option>)}
    </select>
  );
  if (fullscreen) return <>
    <BarKey glyph="minus" label={S.zoomOut} onPress={when(zoom.zoomOut)} />
    {field}
    <BarKey glyph="plus" label={S.zoomIn} onPress={when(zoom.zoomIn)} />
    <BarKey glyph="rotate" label={S.rotate} onPress={when(zoom.rotate)} />
  </>;
  return (
    <div className="photo-tools viewer-chrome" role="group" aria-label={S.zoom}>
      <RoundKey glyph="minus" label={S.zoomOut} onPress={when(zoom.zoomOut)} />
      {field}
      <RoundKey glyph="plus" label={S.zoomIn} onPress={when(zoom.zoomIn)} />
      <RoundKey glyph="actual" label={S.actualSize} onPress={when(() => zoom.zoomTo(100))} />
      <RoundKey glyph="fit" label={S.fitHint} pressed={zoom.fitted} onPress={when(zoom.fitToView)} />
      <RoundKey glyph="rotate" label={S.rotate} onPress={when(zoom.rotate)} />
      {ready && <span className="photo-resolution">{formatResolution(size.width, size.height)}</span>}
    </div>
  );
}
