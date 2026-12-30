import { useState, type CSSProperties } from "react";

/** El botón de la pestaña donde se está. Es uno solo y se desliza. */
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
      data-going={travelling || undefined}
      /* Ya ha llegado: si cambia el tamaño de la ventana, no hay viaje. */
      onTransitionEnd={({ propertyName }) => {
        if (propertyName === "top") setAt({ index: at.index, from: at.index });
      }}
      style={{ "--rail-row": row } as CSSProperties}
    />
  );
}
