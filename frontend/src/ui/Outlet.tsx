import { useCallback, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";

/* Un hueco con nombre que otra pieza llena desde lejos.
 *
 * La carcasa pone `<Outlet name="transport" />` donde caben los mandos de
 * una vista, y la vista los manda con `<Fill name="transport">`. Ninguna
 * de las dos sabe de la otra: solo comparten el nombre. */

export type OutletName = "transport" | "status";

const useHosts = create<Partial<Record<OutletName, HTMLElement | null>>>(() => ({}));

export function Outlet({ name }: { name: OutletName }) {
  const attach = useCallback((host: HTMLElement | null) => useHosts.setState({ [name]: host }), [name]);
  /* No se pinta, pero pasa la esquina del hueco a lo que llegue. */
  return <div ref={attach} style={{ display: "contents", borderRadius: "inherit" }} />;
}

/** Sin hueco montado no pinta nada, y aparece en cuanto lo haya. */
export function Fill({ name, children }: { name: OutletName; children: ReactNode }) {
  const host = useHosts((hosts) => hosts[name]);
  return host ? createPortal(children, host) : null;
}
