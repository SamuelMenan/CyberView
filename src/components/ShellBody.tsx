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
 * abarca el contorno completo; una fila interior coloca los controles.
 * ═══════════════════════════════════════════════════════════════════════ */

export default function ShellBody({
  rail,
  stageHeader,
  stage,
  side,
  sideLabel,
  sideToggle,
  status,
  transport,
  brand,
}: {
  rail?: ReactNode;
  /** La ruta, flotando sobre el campo negro. Parte del escenario, no de
   * la vista: en la referencia está ahí siempre que hay una tarjeta. */
  stageHeader?: ReactNode;
  stage: ReactNode;
  side?: ReactNode;
  /** El rótulo impreso en el chasis sobre el panel. */
  sideLabel?: string;
  /** Control para contraer o recuperar el panel derecho. */
  sideToggle?: ReactNode;
  status?: ReactNode;
  transport?: ReactNode;
  brand?: ReactNode;
}) {
  /* Reservarle sitio a algo que no está deja una franja de chasis vacía,
   * y se lee como un fallo de pintado. Pasa por los dos lados: sin panel
   * a la derecha, y sin riel a la izquierda — esto último se veía como un
   * margen azul enorme en la pantalla de origen, donde todavía no hay
   * nada escaneado y por tanto no hay riel. */
  const wide = side === undefined ? "is-wide" : "";
  const flush = rail === undefined ? "is-flush" : "";

  return (
    <>
      {rail}

      <div className={`body-stage cv-in ${wide} ${flush}`}>
        {stageHeader}
        <div className="body-stage-content">{stage}</div>
      </div>

      {/* El rótulo va SOBRE la carcasa, encima del panel, no como
          cabecera dentro de él: en la referencia "CARD INFO" está impreso
          en el aparato, como la serigrafía de una cámara. */}
      {side !== undefined && (
        <>
          <div className="body-side-label">
            <span>{sideLabel}</span>
            {sideToggle}
          </div>
          <aside className="body-side" id="body-side-panel">{side}</aside>
        </>
      )}
      {side === undefined && sideToggle !== undefined && (
        <div className="body-side-collapsed-toggle">{sideToggle}</div>
      )}

      <div className={`body-status ${flush}`}>
        {status}
        <div id="viewer-filmstrip-host" className="viewer-filmstrip-host" />
      </div>
      {transport !== undefined && <div className="body-transport">
        <div className="body-transport-controls">
          <div className="transport-standard">{transport}</div>
          <div id="viewer-transport-host" className="viewer-transport-host" />
        </div>
      </div>}
      {brand}
    </>
  );
}
