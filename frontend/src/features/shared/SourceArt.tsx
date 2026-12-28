import "./SourceArt.css";

/** Una cámara y su tarjeta: fuera, esperando, o dentro si está conectada. */
export default function SourceArt({ connected = false }: { connected?: boolean }) {
  return (
    <svg className="source-art" viewBox="0 0 92 74" data-in={connected || undefined} aria-hidden="true">
      {/* Antes que el cuerpo: al entrar queda detrás. */}
      <g className="source-art-card">
        <path d="M37 50h13l5 5v17H37Z" />
        <path d="M41 54v4M45 54v4M49 55v3" />
      </g>
      <path d="M25 9l4-6h16l4 6h33a3 3 0 0 1 3 3v35a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3Z" />
      <path d="M7 19h26M65 19h20" />
      <circle cx="49" cy="29" r="16" />
      <circle cx="49" cy="29" r="10" />
      <path d="M43 28a6 6 0 0 1 5-5" />
      <rect x="69" y="12" width="11" height="4" />
      <circle className="source-art-lamp" cx="15" cy="14" r="1.8" />
    </svg>
  );
}
