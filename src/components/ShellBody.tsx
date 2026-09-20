import type { ReactNode } from "react";

import "./ShellBody.css";

/* ═══════════════════════════════════════════════════════════════════════
 * ShellBody — la banda 3: el cuerpo del aparato.
 *
 * Es lo que faltaba, y era la causa de que el diseño se viera vacío: sin
 * panel derecho, sin franja de estado y sin transporte, el escenario se
 * estiraba hasta ocupar el 94 % de la ventana y la carcasa quedaba
 * reducida a un borde.
 *
 * En `referenciafinal.jpg` el cuerpo es denso y sus proporciones son
 * fijas: el riel y el panel derecho no se estiran, la franja de estado y
 * el transporte tienen altura fija, y **lo único que crece con la ventana
 * es el escenario** — exactamente igual que en WMP9.
 *
 * La barra de transporte no lleva fondo: la dibuja `ShellFrame` como
 * `<path>`, porque su canto inferior es el perfil del marco desplazado y
 * escribirlo dos veces garantiza que las dos copias se separen. Esta caja
 * solo coloca los controles encima.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function ShellBody({
  rail,
  stageHeader,
  stage,
  side,
  status,
  transport,
  withBands,
}: {
  rail?: ReactNode;
  /** La ruta, flotando sobre el campo negro. Parte del escenario, no de
   * la vista: en la referencia está ahí siempre que hay una tarjeta. */
  stageHeader?: ReactNode;
  stage: ReactNode;
  side?: ReactNode;
  status?: ReactNode;
  transport?: ReactNode;
  /** A tamaño completo hay que bajar por debajo de título y menú. */
  withBands: boolean;
}) {
  const top = withBands ? "has-bands" : "";
  /* Sin panel, el escenario llega al borde. Reservarle sitio a algo que
   * no está deja una franja de chasis vacía a la derecha, que es la mitad
   * de lo que hacía que esto pareciera roto. */
  const wide = side === undefined ? "is-wide" : "";

  return (
    <>
      {rail}

      <div className={`body-stage cv-in ${top} ${wide}`}>
        {stageHeader}
        <div className="body-stage-content">{stage}</div>
      </div>

      {/* El rótulo del panel va SOBRE la carcasa, encima del panel, no
          como cabecera dentro de él: en la referencia "CARD INFO" está
          impreso en el chasis. */}
      {side !== undefined && <aside className={`body-side ${top}`}>{side}</aside>}

      {status !== undefined && <div className="body-status">{status}</div>}
      {transport !== undefined && <div className="body-transport">{transport}</div>}
    </>
  );
}
