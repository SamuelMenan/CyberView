/* El pie, conectado a lo que está pasando. Son componentes y no hooks en
 * `AppShell` para que el tiempo de un vídeo, que cambia varias veces por
 * segundo, no repinte el aparato entero. */

import StatusStrip from "../shell/status/StatusStrip";
import TransportBar from "../shell/transport/TransportBar";
import { useReadout } from "./useReadout";
import { useTransport } from "./useTransport";

export function Status() {
  const { status, counts, totalLabel, totalValue, running } = useReadout();
  return <StatusStrip status={status} counts={counts} totalLabel={totalLabel} totalValue={totalValue} lit={running} />;
}

export function Transport() {
  const { progress } = useReadout();
  return <TransportBar progress={progress} {...useTransport()} />;
}
