import { useLayoutEffect, useRef } from "react";
import "./CameraCard.css";
import { play } from "../../utils/motion";

import { formatSize, STRINGS } from "../../strings";
import type { Drive } from "../../types/media";

/* ═══════════════════════════════════════════════════════════════════════
 * CameraCard — la tarjeta detectada, en la pantalla de origen.
 *
 * `SPEC.md` §27 dibuja exactamente esto: el rótulo CAMERA STORAGE, el
 * modelo, la letra de unidad, el espacio y un botón OPEN.
 *
 * # Lo que NO enseña, y por qué
 *
 * El mock del SPEC lleva además `342 photos` y `18 videos`. No están.
 * Contarlos exige recorrer la tarjeta entera **antes** de que nadie lo
 * haya pedido, y `PLAN.md` §1 dice que la sesión dura entre 2 y 15
 * minutos y que ninguna operación bloquea. Un lector USB 2.0 tardaría
 * minutos en poder escribir esos dos números, y para entonces el usuario
 * ya habría pulsado OPEN.
 *
 * # El modelo no se adivina
 *
 * `SPEC.md` §27, dos veces: *do not assume every removable drive is a
 * camera* y *do not fake hardware detection*. Hay tres respuestas, en
 * este orden: el modelo deducido del EXIF si ya se escaneó, la etiqueta
 * del volumen si la hay, y `SD CARD`. Nunca una heurística sobre la
 * etiqueta — un pendrive llamado `SONY` no es una cámara.
 * ═══════════════════════════════════════════════════════════════════════ */

interface CameraCardProps {
  drive: Drive;
  /**
   * El modelo deducido del EXIF, si ya se escaneó esta tarjeta.
   *
   * Antes de escanear no se sabe y no se finge: manda la etiqueta del
   * volumen, y si tampoco la hay, `SD CARD`.
   */
  model?: string | null;
  onOpen: (path: string) => void;
}

export default function CameraCard({ drive, model, onOpen }: CameraCardProps) {
  const used = Math.max(0, drive.total - drive.available);

  /* Una tarjeta recién formateada da 0 de total en algunos lectores. Sin
   * la guarda, el medidor sería `NaN%` y el navegador lo pintaría lleno. */
  const fraction = drive.total > 0 ? used / drive.total : 0;
  const percent = `${Math.round(fraction * 100)}%`;

  /* Se acaba de conectar: aparece como algo que llega. */
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (box.current) play(box.current, [{ opacity: 0, transform: "translateY(10%) scale(0.82)" }, { opacity: 1, transform: "none" }], "press");
  }, []);
  return (
    <section ref={box} className="camcard" aria-label={STRINGS.card.title}>
      <p className="camcard-title">{STRINGS.card.title}</p>

      <div className="camcard-well cv-well cv-in">
        <p className="camcard-name">{model ?? drive.label ?? STRINGS.card.unknown}</p>
        <p className="camcard-mount">{drive.mount}</p>

        <p className="camcard-space">
          {formatSize(used)} {STRINGS.card.of} {formatSize(drive.total)}
        </p>

        {/* El medidor. `.cv-progress` ya existe en el kit y mide cosas que
            avanzan; una tarjeta que se llena es exactamente eso. El valor
            va también en `aria-valuenow` porque la barra es decorativa
            para quien no la ve: el número está arriba, en texto. */}
        <div
          className="camcard-meter cv-progress cv-in"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(fraction * 100)}
          aria-label={STRINGS.card.space}
        >
          <div className="cv-progress-fill" style={{ width: percent }} />
        </div>
      </div>

      {/* Se abre la RAIZ de la unidad, no su `DCIM`.
          Parece que abrir `E:\DCIM` sería más directo, y se lleva por
          delante los vídeos AVCHD, que viven en `PRIVATE/` — `PLAN.md` §6
          excluye media docena de carpetas del escaneo y deja `PRIVATE`
          dentro precisamente por eso. El escáner ya aplana el árbol. */}
      <button type="button" className="cv-btn is-main" onClick={() => onOpen(drive.mount)}>
        {STRINGS.card.open}
      </button>
    </section>
  );
}
