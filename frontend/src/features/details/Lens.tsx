import "./Lens.css";
import type { CSSProperties, ReactNode } from "react";

/* Seis hojas, en un dibujo donde la abertura mide 1: agrandarlo entero es
 * abrir el diafragma. Cada una llega de sobra hasta el aro. */
const FAR = 60;
const corner = (at: number) => { const a = (at / 6) * 2 * Math.PI; return [Math.cos(a), Math.sin(a)]; };
const BLADES = Array.from({ length: 6 }, (_, at) => {
  const [a, b, c] = [corner(at), corner(at + 1), corner(at + 2)];
  const past = (from: number[], to: number[], start = from) => [0, 1].map((i) => start[i] + (to[i] - from[i]) * FAR);
  return [a, past(a, b), past(b, c), b].map((point) => point.map((n) => n.toFixed(3)).join()).join(" ");
});

/** De F2 para abajo está abierto del todo; a F16 queda un punto. */
const openingOf = (fNumber: number) => Math.min(86, Math.max(12, 194 / fNumber));
/** Las hojas, recogidas detrás del aro. */
const CLEAR = 118;

/** El objetivo, con la foto detrás. El diafragma se abre lo que dice ella;
 * con `null`, porque no lo dice o es un vídeo, no tapa nada. */
export default function Lens({ fNumber, turns, children }: { fNumber: number | null; turns?: number; children?: ReactNode }) {
  return (
    <div className="lens">
      <div className="lens-sight" data-turns={turns || undefined}>{children}</div>
      <svg className="lens-iris" aria-hidden="true" viewBox="-100 -100 200 200">
        <g style={{ "--open": fNumber === null ? CLEAR : openingOf(fNumber) } as CSSProperties}>
          {BLADES.map((points) => <polygon key={points} points={points} />)}
        </g>
      </svg>
      <div className="lens-glass" />
    </div>
  );
}
