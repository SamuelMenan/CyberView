/* Contarle a Rust qué tiene delante la cuadrícula, para que haga antes lo que
 * se ve y no haga lo que ya pasó. */

import { invoke } from "@tauri-apps/api/core";

import { hasStandIn } from "./standIn";

/** Los archivos de las celdas montadas, primero los `visible` que se ven. */
export function lookAt(paths: string[], visible: number, size: number): void {
  if (hasStandIn()) return;
  /* Si falla, las miniaturas llegan igual: solo cambia el orden. */
  void invoke("look_at", { paths, visible, size }).catch(() => undefined);
}
