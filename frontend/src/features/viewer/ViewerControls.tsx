import { createPortal } from "react-dom";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import "../../ui/Menu.css";
import "../../ui/TransportKeys.css";
import Led from "../../ui/Led";
import MediaGlyph from "../../ui/MediaGlyph";
import { useUi } from "../../store/ui";
import { STRINGS } from "../../strings";
import { Fill } from "../../ui/Outlet";

const S = STRINGS.viewer;
export default function ViewerControls({ fullscreen, onFullscreen, close, step, count, index, name,
  thumbs, setThumbs, info, setInfo, keepZoom, setKeepZoom, slideshow, setSlideshow, interval, setInterval, isPhoto, onMenuOpen,
  dockHost, onPhotoToolsHost, quiet = false }: {
  fullscreen: boolean; onFullscreen: (value: boolean) => void; close: () => void;
  step: (delta: number) => void; count: number; index: number; name: string;
  thumbs: boolean; setThumbs: (value: boolean) => void; info: boolean; setInfo: (value: boolean) => void;
  keepZoom: boolean; setKeepZoom: (value: boolean) => void;
  slideshow: boolean; setSlideshow: (value: boolean) => void; interval: number; setInterval: (value: number) => void;
  isPhoto: boolean; onMenuOpen: (value: boolean) => void;
  /** Dónde van los mandos a pantalla completa; acoplado, a la barra. */
  dockHost: HTMLElement | null; onPhotoToolsHost: (element: HTMLDivElement | null) => void;
  quiet?: boolean;
}) {
  const statusVisible = useUi((state) => state.statusVisible);
  const setStatusVisible = useUi((state) => state.setStatusVisible);
  const dock = <div className={`viewer-dock viewer-chrome${quiet ? " is-quiet" : ""}`} data-photo={isPhoto || undefined}
    data-docked={!fullscreen || undefined} data-replaces-standard={(!fullscreen && isPhoto) || undefined} role="group" aria-label={S.controls}>
    {(isPhoto || fullscreen) && <div className="transport-group" data-lead={isPhoto || undefined}>
      {isPhoto && <>
        <button type="button" className="transport-btn viewer-play" title={slideshow ? S.pauseSlideshow : S.slideshow}
          aria-label={slideshow ? S.pauseSlideshow : S.slideshow} disabled={count < 2} onClick={() => setSlideshow(!slideshow)}>
          <MediaGlyph name={slideshow ? "pause" : "play"} />
        </button>
        <button type="button" className="transport-key viewer-dial" title={STRINGS.foot.stop} aria-label={STRINGS.foot.stop}
          disabled={!slideshow} onClick={() => setSlideshow(false)}><MediaGlyph name="stop" /></button>
      </>}
      <button type="button" className="transport-key viewer-dial" disabled={count < 2} title={S.previous} aria-label={S.previous} onClick={() => step(-1)}><MediaGlyph name="previous" /></button>
      <button type="button" className="transport-key viewer-dial" disabled={count < 2} title={S.next} aria-label={S.next} onClick={() => step(1)}><MediaGlyph name="next" /></button>
    </div>}
    {isPhoto && <div className="photo-tools-slot" ref={onPhotoToolsHost} />}
  </div>;
  return <>
    <div className="viewer-controls viewer-chrome" role="group" aria-label={S.controls}>
      <span className="viewer-name" title={name}>{name}</span>
      <span className="viewer-count">{index + 1} / {count}</span>
      <button type="button" className="viewer-stage-key cv-out" title={fullscreen ? S.exitFullscreen : S.fullscreen} aria-label={fullscreen ? S.exitFullscreen : S.fullscreen} aria-pressed={fullscreen} onClick={() => onFullscreen(!fullscreen)}><MediaGlyph name={fullscreen ? "restore" : "fullscreen"} /></button>
      <button type="button" className="viewer-stage-key cv-out" title={S.close} aria-label={S.close} onClick={close}><MediaGlyph name="close" /></button>
    </div>
    <div className="viewer-stage-options viewer-chrome" role="group" aria-label={S.controls}>
      <button type="button" className="viewer-stage-key cv-out viewer-status-toggle" aria-pressed={statusVisible}
        title={statusVisible ? S.hideStatus : S.showStatus} aria-label={statusVisible ? S.hideStatus : S.showStatus}
        onClick={() => { const next = !statusVisible; if (next) setThumbs(false); setStatusVisible(next); }}>
        <Led />
      </button>
      <button type="button" className="viewer-stage-key cv-out" aria-pressed={thumbs} title={S.thumbnails} aria-label={S.thumbnails} onClick={() => { const next = !thumbs; if (next) setStatusVisible(false); setThumbs(next); }}><MediaGlyph name="thumbnails" /></button>
      <Dropdown.Root onOpenChange={onMenuOpen}>
        <Dropdown.Trigger asChild><button type="button" className="viewer-stage-key cv-out" title={S.tools} aria-label={S.tools}><MediaGlyph name="options" /></button></Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content className="menu-pop viewer-menu" side="top" align="start" sideOffset={8}>
            <Dropdown.CheckboxItem className="menu-item" checked={info} onCheckedChange={setInfo}>{S.info}<Dropdown.ItemIndicator>✓</Dropdown.ItemIndicator></Dropdown.CheckboxItem>
            <Dropdown.CheckboxItem className="menu-item" checked={keepZoom} onCheckedChange={setKeepZoom} disabled={!isPhoto}>{S.keepZoom}<Dropdown.ItemIndicator>✓</Dropdown.ItemIndicator></Dropdown.CheckboxItem>
            <Dropdown.Item className="menu-item" disabled={!isPhoto || count < 2} onSelect={() => setSlideshow(!slideshow)}>{slideshow ? S.pauseSlideshow : S.slideshow}</Dropdown.Item>
            <Dropdown.Label className="viewer-menu-label">{S.interval}</Dropdown.Label>
            <Dropdown.RadioGroup value={String(interval)} onValueChange={value => setInterval(Number(value))}>
              {[3, 5, 10].map(seconds => <Dropdown.RadioItem key={seconds} className="menu-item" value={String(seconds)}>{seconds} {S.seconds}<Dropdown.ItemIndicator>✓</Dropdown.ItemIndicator></Dropdown.RadioItem>)}
            </Dropdown.RadioGroup>
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
    </div>
    {!fullscreen ? <Fill name="transport">{dock}</Fill> : dockHost && createPortal(dock, dockHost)}
  </>;
}
