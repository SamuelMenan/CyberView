import type { ReactNode } from "react";

import "./TransportDock.css";
import { Outlet } from "../../ui/Outlet";

/** La fila de la barra: los mandos de siempre y los que añada la vista. */
export default function TransportDock({ children }: { children: ReactNode }) {
  return (
    <div className="transport-row">
      <div className="transport-standard">{children}</div>
      <Outlet name="transport" />
    </div>
  );
}
