import { useState } from "react";

/** El resplandor de la foto en el negro de alrededor: la misma miniatura,
 * desenfocada y casi apagada. Al cambiar de foto, una se funde en otra. */
export default function ViewerAmbient({ src }: { src: string | null }) {
  const [layers, setLayers] = useState<(string | null)[]>([src]);
  const [ready, setReady] = useState<string | null>(null);
  if (layers[0] !== src) setLayers([src, layers[0]]);
  const lit = src === null || ready === src ? src : layers[1];
  return (
    <div className="viewer-ambient" aria-hidden="true">
      {layers.map((layer) => layer !== null
        && <img key={layer} src={layer} alt="" data-lit={layer === lit || undefined} onLoad={() => setReady(layer)} />)}
    </div>
  );
}
