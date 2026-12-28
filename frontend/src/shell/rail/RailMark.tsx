import { useState, type CSSProperties } from "react";

/** El fondo de la pestaña donde se está. Es uno solo y viaja: el borde que
 * va delante corre más que el de atrás, y por eso se estira por el camino. */
export default function RailMark({ index }: { index: number }) {
  const [at, setAt] = useState({ index, from: index });
  if (index !== at.index) setAt({ index, from: at.index });

  /* Sin pestaña activa se apaga donde estaba, y al volver aparece en la
   * nueva sin cruzar el riel. */
  const row = at.index === -1 ? Math.max(0, at.from) : at.index;
  const travelling = at.index !== -1 && at.from !== -1 && at.index !== at.from;
  return (
    <span
      className="rail-mark"
      aria-hidden="true"
      data-off={at.index === -1 || undefined}
      data-going={travelling ? (at.index > at.from ? "down" : "up") : undefined}
      /* Ya ha llegado: si cambia el tamaño de la ventana, no hay viaje. */
      onTransitionEnd={({ propertyName }) => {
        const tail = at.index > at.from ? "top" : "bottom";
        if (propertyName === tail) setAt({ index: at.index, from: at.index });
      }}
      style={{ "--rail-row": row } as CSSProperties}
    />
  );
}
