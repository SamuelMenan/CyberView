import type { Ref } from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import "../../ui/Menu.css";
import Led from "../../ui/Led";
import MediaGlyph, { type MediaGlyphName } from "../../ui/MediaGlyph";
import { Fill } from "../../ui/Outlet";
import KeyPair from "../../ui/KeyPair";
import RoundKey from "../../ui/RoundKey";
import { useUi } from "../../store/ui";
import { useWindow } from "../../store/window";
import { STRINGS } from "../../strings";
import BarKey from "./BarKey";
import FullscreenBar from "./FullscreenBar";
import { INTERVALS, type useSlideshow } from "./useSlideshow";

const S = STRINGS.viewer;

type Slideshow = ReturnType<typeof useSlideshow>;
interface File { name: string; isPhoto: boolean; position: number; count: number }
interface Options {
  info: boolean; setInfo: (value: boolean) => void;
  keepZoom: boolean; setKeepZoom: (value: boolean) => void;
}

/** Los mandos del visor: qué archivo es, qué se enseña y cómo pasar. */
export default function ViewerControls({ file, slideshow, options, step, close, onMenuOpen, photoToolsRef }: {
  file: File; slideshow: Slideshow; options: Options;
  step: (delta: number) => void; close: () => void;
  onMenuOpen: (open: boolean) => void;
  photoToolsRef: Ref<HTMLDivElement>;
}) {
  const fullscreen = useWindow((s) => s.fullscreen);
  const menu = <OptionsMenu file={file} slideshow={slideshow} options={options} fullscreen={fullscreen} onOpenChange={onMenuOpen} />;
  if (fullscreen) return <FullscreenBar file={file} slideshow={slideshow} step={step} options={menu} photoToolsRef={photoToolsRef} />;
  return <>
    <FileBar file={file} close={close} />
    <div className="viewer-stage-options viewer-chrome" role="group" aria-label={S.controls}>
      <StripToggles />
      {menu}
    </div>
    {file.isPhoto && <Fill name="transport"><Dock file={file} slideshow={slideshow} step={step} photoToolsRef={photoToolsRef} /></Fill>}
  </>;
}

/** Una tecla de cristal, de las que van sobre la imagen. */
function StageKey({ glyph, label, onPress, pressed }: {
  glyph: MediaGlyphName; label: string; onPress: () => void; pressed?: boolean;
}) {
  return <button type="button" className="viewer-stage-key cv-glass-dark" title={label} aria-label={label}
    aria-pressed={pressed} onClick={onPress}><MediaGlyph name={glyph} /></button>;
}

function FileBar({ file, close }: { file: File; close: () => void }) {
  const setFullscreen = useWindow((s) => s.setFullscreen);
  return <div className="viewer-controls viewer-chrome" role="group" aria-label={S.controls}>
    <span className="viewer-name" title={file.name}>{file.name}</span>
    <span className="viewer-count">{file.position} / {file.count}</span>
    <StageKey glyph="fullscreen" label={S.fullscreen} onPress={() => setFullscreen(true)} />
    <StageKey glyph="close" label={S.close} onPress={close} />
  </div>;
}

/** Estado y tira de fotos comparten sitio: encender una apaga la otra. */
function StripToggles() {
  const status = useUi((s) => s.statusVisible);
  const setStatus = useUi((s) => s.setStatusVisible);
  const thumbs = useUi((s) => s.filmstripVisible);
  const setThumbs = useUi((s) => s.setFilmstripVisible);
  const statusLabel = status ? S.hideStatus : S.showStatus;
  return <>
    <button type="button" className="viewer-stage-key cv-glass-dark" aria-pressed={status} title={statusLabel} aria-label={statusLabel}
      onClick={() => { if (!status) setThumbs(false); setStatus(!status); }}><Led /></button>
    <StageKey glyph="thumbnails" label={S.thumbnails} pressed={thumbs}
      onPress={() => { if (!thumbs) setStatus(false); setThumbs(!thumbs); }} />
  </>;
}

function OptionsMenu({ file, slideshow, options, fullscreen, onOpenChange }: {
  file: File; slideshow: Slideshow; options: Options; fullscreen: boolean; onOpenChange: (open: boolean) => void;
}) {
  const picture = useUi((s) => s.pictureVisible);
  const setPicture = useUi((s) => s.setPictureVisible);
  const tick = <Dropdown.ItemIndicator>✓</Dropdown.ItemIndicator>;
  return <Dropdown.Root onOpenChange={onOpenChange}>
    <Dropdown.Trigger asChild>
      {fullscreen ? <BarKey glyph="options" label={S.tools} />
        : <button type="button" className="viewer-stage-key cv-glass-dark" title={S.tools} aria-label={S.tools}><MediaGlyph name="options" /></button>}
    </Dropdown.Trigger>
    <Dropdown.Portal>
      <Dropdown.Content className="menu-pop viewer-menu" side="top" align="start" sideOffset={8}>
        <Dropdown.CheckboxItem className="menu-item" checked={options.info} onCheckedChange={options.setInfo}>{S.info}{tick}</Dropdown.CheckboxItem>
        <Dropdown.CheckboxItem className="menu-item" checked={options.keepZoom} onCheckedChange={options.setKeepZoom} disabled={!file.isPhoto}>{S.keepZoom}{tick}</Dropdown.CheckboxItem>
        <Dropdown.CheckboxItem className="menu-item" checked={picture} onCheckedChange={setPicture}>{S.picture}{tick}</Dropdown.CheckboxItem>
        <Dropdown.Item className="menu-item" disabled={!file.isPhoto || file.count < 2} onSelect={slideshow.toggle}>
          {slideshow.on ? S.pauseSlideshow : S.slideshow}
        </Dropdown.Item>
        <Dropdown.Label className="viewer-menu-label">{S.interval}</Dropdown.Label>
        <Dropdown.RadioGroup value={String(slideshow.interval)} onValueChange={(value) => slideshow.setInterval(Number(value))}>
          {INTERVALS.map((seconds) => <Dropdown.RadioItem key={seconds} className="menu-item" value={String(seconds)}>
            {seconds} {S.seconds}{tick}
          </Dropdown.RadioItem>)}
        </Dropdown.RadioGroup>
      </Dropdown.Content>
    </Dropdown.Portal>
  </Dropdown.Root>;
}

/** Los redondos de una foto, en lugar de los de siempre en la barra. Un
 * vídeo usa los de la barra. */
function Dock({ file, slideshow, step, photoToolsRef }: {
  file: File; slideshow: Slideshow; step: (delta: number) => void; photoToolsRef: Ref<HTMLDivElement>;
}) {
  const several = file.count > 1;
  return <div className="viewer-dock viewer-chrome" role="group" aria-label={S.controls} data-replaces-standard>
    <div className="transport-group" data-lead>
      <KeyPair>
        <RoundKey big glyph={slideshow.on ? "pause" : "play"} label={slideshow.on ? S.pauseSlideshow : S.slideshow}
          onPress={several ? slideshow.toggle : undefined} />
        <RoundKey glyph="stop" label={STRINGS.foot.stop} onPress={slideshow.on ? slideshow.stop : undefined} />
      </KeyPair>
      <KeyPair>
        <RoundKey glyph="previous" label={S.previous} onPress={several ? () => step(-1) : undefined} />
        <RoundKey glyph="next" label={S.next} onPress={several ? () => step(1) : undefined} />
      </KeyPair>
    </div>
    <div className="photo-tools-slot" ref={photoToolsRef} />
  </div>;
}
