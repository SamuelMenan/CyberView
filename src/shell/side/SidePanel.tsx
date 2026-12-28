import type { ReactNode } from "react";

import "./SidePanel.css";
import MediaGlyph from "../../components/MediaGlyph";
import { STRINGS } from "../../strings";

const PANEL_ID = "side-panel";

/** Abre o cierra el panel. Con él cerrado flota sobre el centro. */
export function SideToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const label = open ? STRINGS.meta.hideCardInfo : STRINGS.meta.showCardInfo;
  return (
    <button
      type="button"
      className={`side-toggle cv-out${open ? "" : " is-floating"}`}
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
  return (
    <>
      <div className="side-label">
        <span>{label}</span>
        <SideToggle open onToggle={onClose} />
      </div>
      <aside className="side-panel" id={PANEL_ID}>{children}</aside>
    </>
  );
}
