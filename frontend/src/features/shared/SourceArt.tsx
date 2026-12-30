import "./SourceArt.css";
import { cameraPicture } from "../../utils/camera";

/** Una cámara y su tarjeta: fuera, esperando, o dentro si está conectada.
 * La cámara es la de su familia, si ya se sabe el modelo. */
export default function SourceArt({ connected = false, model }: { connected?: boolean; model?: string | null }) {
  return (
    <span className="source-art" data-in={connected || undefined} aria-hidden="true">
      {/* Antes que la cámara: al entrar queda detrás. */}
      <img className="source-art-card" src="/cameras/card.png" alt="" draggable={false} />
      <img className="source-art-camera" src={cameraPicture(model)} alt="" draggable={false} />
    </span>
  );
}
