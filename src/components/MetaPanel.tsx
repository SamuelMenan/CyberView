import type { ReactNode } from "react";
import "./MetaPanel.css";

/* ═══════════════════════════════════════════════════════════════════════
 * MetaPanel — la ficha CAMERA INFORMATION (SPEC §14).
 *
 * NO es temporal. Presentación pura: los textos entran por props para que
 * la sesión 5 los conecte a strings.ts sin tocar este archivo.
 *
 * La regla que manda sobre el diseño
 * ──────────────────────────────────
 * SPEC §14 es explícito: "If metadata is missing, simply show what is
 * available. The application must never fail because EXIF is incomplete."
 *
 * Así que TODOS los campos son opcionales y el componente:
 *   · omite la fila si el campo no viene,
 *   · omite el bloque entero si no viene ninguno de sus campos,
 *   · y NUNCA pinta un guion de relleno.
 *
 * Esto último no es cosmético. Una ficha llena de "—" dice "esta cámara no
 * guardó nada", que suele ser mentira: lo normal es que la foto venga de
 * WhatsApp o de una captura y el EXIF se haya perdido por el camino. Un
 * bloque que no aparece no afirma nada; un guion sí.
 *
 * El caso de una ficha completamente vacía es REAL y frecuente, no un
 * borde teórico — por eso tiene su propio mensaje en vez de dejar la caja
 * en blanco.
 * ═══════════════════════════════════════════════════════════════════════ */

export type MediaMeta = {
  /* Identidad */
  make?: string;
  model?: string;
  /* Imagen */
  megapixels?: string;
  resolution?: string;
  fileSize?: string;
  /* Exposición */
  iso?: string;
  shutter?: string;
  aperture?: string;
  focal?: string;
  /* Captura */
  date?: string;
  time?: string;
};

export type MetaLabels = {
  title: string;
  iso: string;
  shutter: string;
  aperture: string;
  focal: string;
  resolution: string;
  size: string;
  date: string;
  time: string;
  empty: string;
};

/* Una lectura. SPEC §14 NO pide una tabla de clave/valor: pide una pila
 * de valores que se describen solos —`ISO 100`, `1/250`, `F3.5`, `5.0 mm`,
 * `4000 × 3000`— que es como lo muestra la pantalla de una cámara.
 *
 * La primera versión de este componente sí era una tabla, y por eso
 * `4000 × 3000` se salía 44px del panel: no cabe un rótulo y un valor
 * largo en 131du. No era un problema de ancho, era la estructura
 * equivocada.
 *
 * El rótulo sigue existiendo, pero solo para lectores de pantalla: `1/250`
 * suelto es obvio para quien hace fotos y opaco para quien escucha. */
function Read({
  label,
  value,
  prefix,
}: {
  label: string;
  value?: string;
  prefix?: string;
}) {
  if (!value) return null;
  return (
    <div className="meta-read" aria-label={`${label} ${value}`}>
      {prefix ? <span className="meta-pre">{prefix}</span> : null}
      {value}
    </div>
  );
}

/* Un bloque se dibuja solo si alguno de sus hijos ha sobrevivido al filtro
 * de Row. Se comprueba sobre los VALORES, no sobre los hijos ya
 * renderizados: contar nodos de React aquí sería frágil y además obligaría
 * a recorrerlos. */
function Block({
  has,
  children,
}: {
  has: (string | undefined)[];
  children: ReactNode;
}) {
  if (!has.some(Boolean)) return null;
  return <div className="meta-block cv-in">{children}</div>;
}

export default function MetaPanel({
  meta,
  labels,
}: {
  meta: MediaMeta;
  labels: MetaLabels;
}) {
  const nameplate = [meta.make, meta.model].filter(Boolean).join(" ");
  const anything = Object.values(meta).some(Boolean);

  return (
    <section className="meta">
      <h4 className="meta-title">{labels.title}</h4>

      {!anything ? <p className="meta-empty">{labels.empty}</p> : null}

      {/* La placa del modelo. Es lo único de la ficha que no es una
          lectura numérica, y por eso va grabada en vez de en pozo: es la
          chapa del aparato, no una medida suya. */}
      {nameplate ? <div className="meta-plate">{nameplate}</div> : null}

      <Block has={[meta.megapixels, meta.resolution, meta.fileSize]}>
        {meta.megapixels ? (
          <div className="meta-mp">{meta.megapixels}</div>
        ) : null}
        <Read label={labels.resolution} value={meta.resolution} />
        <Read label={labels.size} value={meta.fileSize} />
      </Block>

      <Block has={[meta.iso, meta.shutter, meta.aperture, meta.focal]}>
        <Read label={labels.iso} value={meta.iso} prefix="ISO" />
        <Read label={labels.shutter} value={meta.shutter} />
        <Read label={labels.aperture} value={meta.aperture} />
        <Read label={labels.focal} value={meta.focal} />
      </Block>

      <Block has={[meta.date, meta.time]}>
        <Read label={labels.date} value={meta.date} />
        <Read label={labels.time} value={meta.time} />
      </Block>
    </section>
  );
}
