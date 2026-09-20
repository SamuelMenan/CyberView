/* Todo el copy de interfaz, en un solo sitio.
 *
 * Regla de CLAUDE.md: ninguna cadena visible se escribe dentro de un
 * componente. El español se añade más adelante *desde aquí*, no
 * buscándolas por el árbol.
 *
 * El registro es el de una cámara: mayúsculas, corto, técnico. `SCAN
 * COMPLETE`, no "¡Listo!". Nada de signos de exclamación ni de tono
 * conversacional — esto es un aparato, no una aplicación que te saluda.
 *
 * Los mensajes de error NO están aquí. Vienen de Rust, que garantiza que
 * son frases humanas (`error.rs`), y se muestran tal cual. Cuando llegue
 * el español se traducirán por su `code`, y entonces sí vivirán aquí.
 */

export const STRINGS = {
  app: {
    name: "CYBERVIEW",
  },

  home: {
    /* La pantalla vacía del SPEC §27: sin tarjeta, se ofrece elegir
     * carpeta a mano. No se finge detección de hardware. */
    title: "NO SOURCE SELECTED",
    hint: "Choose a folder or drive to scan.",
    choose: "CHOOSE FOLDER",
  },

  scan: {
    scanning: "SCANNING",
    complete: "SCAN COMPLETE",
    cancelled: "SCAN CANCELLED",
    cancel: "CANCEL",
    empty: "NO MEDIA FOUND",
  },

  library: {
    view: "VIEW MEDIA",
    back: "BACK",
  },

  /* Rótulos de lectura. Van en un pozo, en monoespaciada, alineados a la
   * derecha — son valores técnicos, no prosa. */
  readout: {
    files: "FILES",
    folders: "FOLDERS",
    size: "SIZE",
    skipped: "SKIPPED",
  },
} as const;

/** Unidades en base 1024, como las cuenta Windows. */
const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/**
 * Tamaño legible para un pozo de lectura.
 *
 * Una cifra decimal a partir de KB y ninguna en bytes: "1.5 KB" informa,
 * "1.5 B" es ruido. Vive aquí y no en el componente porque el formato es
 * copy: cuando llegue el español, la coma decimal se decide en este
 * archivo.
 */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} ${UNITS[0]}`;

  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${UNITS[unit]}`;
}
