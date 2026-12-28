import { useEffect } from "react";
import { VOLUME_STEP } from "../../utils/track";

interface ViewerKeys {
  close: () => void;
  fullscreen: boolean;
  setFullscreen: (on: boolean) => void;
  step: (delta: number) => void;
  /** Al primero o al último. */
  toEdge: (way: 1 | -1) => void;
  toggle: () => void;
  volume: number;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  isVideo?: boolean;
}

export function useViewerKeys({
  close, fullscreen, setFullscreen, step, toEdge, toggle, volume, setVolume, toggleMute, isVideo = true,
}: ViewerKeys): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable ||
        target.closest('input, textarea, select, [role="menu"], [role="menubar"], [role="dialog"]'))) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (fullscreen) setFullscreen(false);
        else close();
        return;
      }
      if ((event.altKey && event.key === "Enter") || event.key === "F11") {
        event.preventDefault();
        setFullscreen(!fullscreen);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Enter/Espacio pertenecen al botón enfocado, no al reproductor global.
      if (target instanceof HTMLElement && target.closest('button, a[href], [role="button"]')) return;
      switch (event.key) {
        case "ArrowLeft": step(-1); break;
        case "ArrowRight": step(1); break;
        case "Home": toEdge(-1); break;
        case "End": toEdge(1); break;
        case "ArrowUp": if (!isVideo) return; setVolume(volume + VOLUME_STEP); break;
        case "ArrowDown": if (!isVideo) return; setVolume(volume - VOLUME_STEP); break;
        case "m": case "M": if (!isVideo) return; toggleMute(); break;
        /* Con una foto, cierra el vistazo que abrió en la galería. */
        case " ": if (event.repeat) break; if (isVideo) toggle(); else close(); break;
        default: return;
      }
      event.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close, fullscreen, setFullscreen, step, toEdge, toggle, volume, setVolume, toggleMute, isVideo]);
}
