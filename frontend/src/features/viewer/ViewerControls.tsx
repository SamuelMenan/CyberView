import type { Ref } from "react";
import { createPortal } from "react-dom";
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
import { INTERVALS, type useSlideshow } from "./useSlideshow";

const S = STRINGS.viewer;

type Slideshow = ReturnType<typeof useSlideshow>;
interface File { name: string; isPhoto: boolean; position: number; count: number }
interface Options {
  info: boolean; setInfo: (value: boolean) => void;
  keepZoom: boolean; setKeepZoom: (value: boolean) => void;
}

/** Los mandos del visor: qué archivo es, qué se enseña y cómo pasar. */
export default function ViewerControls({ file, slideshow, options, step, close, quiet, onMenuOpen, dockHost, photoToolsRef }: {
  file: File; slideshow: Slideshow; options: Options;
  step: (delta: number) => void; close: () => void;
  quiet: boolean; onMenuOpen: (open: boolean) => void;
  /** Dónde van los mandos a pantalla completa; acoplado, a la barra. */
  dockHost: HTMLElement | null; photoToolsRef: Ref<HTMLDivElement>;
}) {
  const fullscreen = useWindow((s) => s.fullscreen);
  const dock = <Dock file={file} slideshow={slideshow} step={step} quiet={quiet} fullscreen={fullscreen} photoToolsRef={photoToolsRef} />;
  return <>
    <FileBar file={file} fullscreen={fullscreen} close={close} />
    <div className="viewer-stage-options viewer-chrome" role="group" aria-label={S.controls}>
      <StripToggles />
      <OptionsMenu file={file} slideshow={slideshow} options={options} onOpenChange={onMenuOpen} />
    </div>
    {!fullscreen ? <Fill name="transport">{dock}</Fill> : dockHost && createPortal(dock, dockHost)}
  </>;
}

/** Una tecla de cristal, de las que van sobre la imagen. */
function StageKey({ glyph, label, onPress, pressed }: {
  glyph: MediaGlyphName; label: string; onPress: () => void; pressed?: boolean;
}) {
  return <button type="button" className="viewer-stage-key cv-glass-dark" title={label} aria-label={label}
    aria-pressed={pressed} onClick={onPress}><MediaGlyph name={glyph} /></button>;
}

function FileBar({ file, fullscreen, close }: { file: File; fullscreen: boolean; close: () => void }) {
  const setFullscreen = useWindow((s) => s.setFullscreen);
  return <div className="viewer-controls viewer-chrome" role="group" aria-label={S.controls}>
    <span className="viewer-name" title={file.name}>{file.name}</span>
    <span className="viewer-count">{file.position} / {file.count}</span>
    <StageKey glyph={fullscreen ? "restore" : "fullscreen"} label={fullscreen ? S.exitFullscreen : S.fullscreen}
      pressed={fullscreen} onPress={() => setFullscreen(!fullscreen)} />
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

function OptionsMenu({ file, slideshow, options, onOpenChange }: {
  file: File; slideshow: Slideshow; options: Options; onOpenChange: (open: boolean) => void;
}) {
  const picture = useUi((s) => s.pictureVisible);
  const setPicture = useUi((s) => s.setPictureVisible);
  const tick = <Dropdown.ItemIndicator>✓</Dropdown.ItemIndicator>;
  return <Dropdown.Root onOpenChange={onOpenChange}>
    <Dropdown.Trigger asChild>
      <button type="button" className="viewer-stage-key cv-glass-dark" title={S.tools} aria-label={S.tools}><MediaGlyph name="options" /></button>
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

/** Los redondos. Acoplado, una foto pone los suyos en lugar de los de la
 * barra, y un vídeo usa los de la barra. */
function Dock({ file, slideshow, step, quiet, fullscreen, photoToolsRef }: {
  file: File; slideshow: Slideshow; step: (delta: number) => void;
  quiet: boolean; fullscreen: boolean; photoToolsRef: Ref<HTMLDivElement>;
}) {
  const { isPhoto } = file;
  const several = file.count > 1;
  return <div className={`viewer-dock viewer-chrome${quiet ? " is-quiet" : ""}`} role="group" aria-label={S.controls}
    data-photo={isPhoto || undefined} data-docked={!fullscreen || undefined}
    data-replaces-standard={(!fullscreen && isPhoto) || undefined}>
    {(isPhoto || fullscreen) && <div className="transport-group" data-lead={isPhoto || undefined}>
      {isPhoto && <KeyPair>
        <RoundKey big glyph={slideshow.on ? "pause" : "play"} label={slideshow.on ? S.pauseSlideshow : S.slideshow}
          onPress={several ? slideshow.toggle : undefined} />
        <RoundKey className="viewer-dial" glyph="stop" label={STRINGS.foot.stop} onPress={slideshow.on ? slideshow.stop : undefined} />
      </KeyPair>}
      <KeyPair>
        <RoundKey className="viewer-dial" glyph="previous" label={S.previous} onPress={several ? () => step(-1) : undefined} />
        <RoundKey className="viewer-dial" glyph="next" label={S.next} onPress={several ? () => step(1) : undefined} />
      </KeyPair>
    </div>}
    {isPhoto && <div className="photo-tools-slot" ref={photoToolsRef} />}
  </div>;
}
