/* Todas las medidas de la carcasa, y el único sitio donde están.
 *
 * En unidades de diseño: 1 = un píxel de la referencia, 734 × 442. Quien
 * las usa es `plan.ts` (dónde va cada hueco) y `silhouette.ts` (la curva).
 * Lo que se pueda derivar de otra medida se deriva, no se escribe: así
 * ensanchar el riel o mover el orbe arrastra lo que depende de ellos.
 *
 * Las cifras salen de `referenciafinal copy.jpg` (ventana pequeña) y de
 * `Windows-Media-Player-9.png` (tamaño completo). */

/** Lo que comparten los dos modos. */
export const SHARED = {
  /** El disco. Su centro es también el centro del arco de la esquina. */
  orb: { left: 6, size: 18 },
  /** Tres botones de 20 con dos huecos de 4. */
  windowButtons: { width: 68, height: 20 },
  /** Canal entre el borde del cuerpo y el riel. */
  railLeft: 11,
  /** Paso del riel: la teja i y la pestaña i se leen como una sola fila. */
  tabPitch: 27,
  /** Canal entre el riel y el centro. */
  stageGap: 5,
  /** Panel derecho y sus canales a cada lado. */
  side: { width: 216, right: 11, gap: 6, top: 2 },
  /** Canal derecho del centro sin panel, del estado y de las herramientas. */
  edge: 8,
  /** La franja negra de estado, o la tira de fotos. */
  readout: 31,
  /** Aire entre el cuerpo y lo que tiene debajo. */
  bodyGap: 5,
  /** Fila del orbe, y dentro de ella la de herramientas. */
  orbRow: 26,
  toolbar: { gap: 8, top: 2, height: 20 },
} as const;

/** Ventana pequeña: la silueta flotante. */
export const MIN = {
  orbTop: 12,
  windowButtons: { top: 6, right: 10 },
  bodyTop: 32,
  /* 73 y no los 69 de la referencia: "ALL MEDIA" en Tahoma no cabe en 69. */
  rail: 73,
  /** Tramo fino de la barra; ver `PROFILE.pill*` para el resto. */
  transport: 22,
  /** Márgenes de la fila de mandos y hueco entre ellos. */
  transportRow: { left: 6, right: 8, gap: 8 },
  /** Del fondo de la ventana al canto fino de la barra. */
  lip: 30,
  /** Lo que el estado se mete bajo la barra, para que no asome un hilo. */
  statusTuck: 2,
  /** Iconos sobre el saliente. `lip` los baja hasta que la curva termina. */
  tiles: { size: 22, count: 5, lip: 14 },
  brand: { width: 48, height: 32, bottom: 4 },
} as const;

/** Tamaño completo: título, menú y aplicación, en un rectángulo. */
export const FULL = {
  title: 26,
  menu: 20,
  orbTop: 4,
  windowButtonsRight: 6,
  /** Más ancho: aquí los iconos van dentro de cada pestaña. */
  rail: 93,
  transport: 44,
  transportRow: { left: 12, right: 12, gap: 4 },
  lip: 8,
} as const;

/** El saliente de la izquierda y las curvas de las esquinas. */
export const SILHOUETTE = {
  wingOut: 26,
  wingTop: 32,
  /* Cubre la columna de iconos entera más la S de abajo. */
  wingBottom: 196,
  plateY: 423,
  scoop: 15,
  radius: 7,
  radiusTopLeft: 18,
  radiusChrome: 14,
} as const;

/** Distancia del riel al pomo de la barra: 4 menos que al centro. */
const PILL_LEFT = SHARED.railLeft + MIN.rail + SHARED.stageGap - 4;
const PILL_GAP = 11;

/** Los puntos de la curva, medidos desde el borde del cuerpo. */
export const PROFILE = {
  scoopFrom: 195,
  rampFromRight: 284,
  rampToRight: 113,

  bottomDeep: 440,
  deepTo: 226,
  taperTo: 290,

  sweepOffsetX: 11,
  sweepOffsetY: 11,
  sweepTopY: 365,

  wingBlendBottom: 13,
  wingBlendTop: 10,

  plateFootX: PILL_LEFT - PILL_GAP,

  pillLeft: PILL_LEFT,
  pillRight: 700,
  pillTop: 390,
  pillGap: PILL_GAP,
  pillCap: 10,
} as const;
