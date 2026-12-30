import { useLayoutEffect, useRef, type ReactNode } from "react";

import "./SidePanel.css";
import MediaGlyph from "../../ui/MediaGlyph";
import { useLeave } from "../../ui/useLeave";
import { STRINGS } from "../../strings";
import { play } from "../../utils/motion";

const PANEL_ID = "side-panel";

/** Cerrado, está detrás del borde derecho; el hueco lo recorta. */
const AWAY: Keyframe = { transform: "translateX(100%)" };
const HOME: Keyframe = { transform: "none" };

/** Abre o cierra el panel. Con él cerrado flota sobre el centro. */
export function SideToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const label = open ? STRINGS.meta.hideCardInfo : STRINGS.meta.showCardInfo;
  return (
    <button
      type="button"
      className={`side-toggle cv-glass-dark${open ? "" : " is-floating"}`}
      aria-expanded={open}
      aria-controls={open ? PANEL_ID : undefined}
      title={label}
      aria-label={label}
      onClick={onToggle}
    >
      <MediaGlyph name={open ? "collapseSide" : "expandSide"} />
    </button>
  );
}

/** El panel derecho: su banda de título y la ficha debajo. */
export default function SidePanel({ label, onClose, children }: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const drawer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (drawer.current) play(drawer.current, [AWAY, HOME], "move");
  }, []);
  /* El centro ya ha crecido por debajo cuando el panel se retira. */
  useLeave(drawer, { host: (element) => element.closest(".casing-body"), frames: [HOME, AWAY], spring: "move" });
  return (
    <div className="side-drawer" ref={drawer}>
      <div className="side-label">
        <span>{label}</span>
        <SideToggle open onToggle={onClose} />
      </div>
      <aside className="side-panel" id={PANEL_ID}>{children}</aside>
    </div>
  );
}
