/* Todas las medidas de la carcasa, y el único sitio donde están.
 *
 * En unidades de diseño: 1 = un píxel de la referencia, 734 × 442. Quien
 * las usa es `plan.ts` (dónde va cada hueco) y `silhouette.ts` (la curva).
 * Lo que se pueda derivar de otra medida se deriva, no se escribe: así
 * ensanchar el riel o mover el orbe arrastra lo que depende de ellos.
 *
 * Las cifras salen de `referenciafinal copy.jpg` (ventana pequeña) y de
 * `Windows-Media-Player-9.png` (tamaño completo). */

/** La separación, y no hay otra: del canto de la carcasa a lo que lleva
 * dentro, y entre una pieza y la siguiente. Lo que va pegado a una esquina
 * la comparte también, porque la esquina es concéntrica con ello. */
const GAP = 7;
/** El marco negro del tamaño completo, y lo que asoma la placa base. */
const SCREEN_PAD = 3;
const PLATE_MARGIN = 3;
/** Lo que sube el saliente de la derecha, donde van el buscador y los
 * botones. Medido en `windows-media-player.webp`: el canto es recto y solo
 * sube ahí. */
const TAB = 14;
/** El orbe, pequeño como el de WMP8, y su aire: va sobre el riel, así que
 * entre los dos deciden lo alta que es la franja de arriba. */
const ORB = 14;
const ORB_RING = 5;

/** Lo que comparten los dos modos. */
export const SHARED = {
  gap: GAP,
  /** El disco. Su centro es también el centro del arco de la esquina. */
  orb: { size: ORB, ring: ORB_RING },
  /** Tres botones de 20 con dos huecos de 4. */
  windowButtons: { width: 68, height: 20 },
  /** Paso del riel: la teja i y la pestaña i se leen como una sola fila. */
  tabPitch: 27,
  /** Ancho del panel derecho. */
  side: 216,
  /** La franja negra de estado, o la tira de fotos. */
  readout: 31,
  /** La fila de herramientas, a la derecha del orbe. */
  toolbar: { gap: 8, height: 20 },
} as const;

/** Ventana pequeña: la silueta flotante. */
export const MIN = {
  orbTop: TAB + ORB_RING,
  windowButtons: { top: GAP, right: GAP },
  /** Bajo el orbe, y a la misma altura las tres cajas: riel, centro y panel. */
  bodyTop: TAB + ORB_RING + ORB + ORB_RING,
  /* 73 y no los 69 de la referencia: "ALL MEDIA" en Tahoma no cabe en 69. */
  rail: 73,
  /** Tramo fino de la barra; ver `PROFILE.pill*` para el resto. */
  transport: 22,
  /** Márgenes de la fila de mandos y hueco entre ellos. */
  transportRow: { left: 6, right: 8, gap: 8 },
  /** La línea del tiempo, de lado a lado encima de los mandos. */
  seekRow: 12,
  /** Del fondo de la ventana al canto fino de la barra. */
  lip: 26,
  /** Iconos sobre el saliente. `lip` los baja hasta que la curva termina. */
  tiles: { size: 22, count: 5, lip: 12 },
  /** El símbolo, centrado en la repisa de abajo a la izquierda. */
  brand: { width: 46, height: 34 },
  /** El buscador, sobre el hombro y al lado de los botones. */
  search: { top: GAP + 1, right: GAP + 68 + GAP, width: 96, height: 18 },
} as const;

/** Tamaño completo: título, menú y aplicación, en un rectángulo. */
export const FULL = {
  title: 26,
  menu: 20,
  /** Del menú al marco negro: el hombro y la fila del orbe. */
  orbRow: 41,
  toolbarTop: 14,
  orbTop: 17,
  windowButtonsRight: GAP,
  /** Más ancho: aquí los iconos van dentro de cada pestaña. */
  rail: 93,
  transport: 57,
  transportRow: { left: 10, right: 10, gap: 4 },
  lip: PLATE_MARGIN + GAP,
  /** El buscador, sobre el hombro. */
  search: { right: PLATE_MARGIN + GAP, width: 196, top: 9, height: 20 },
  /** El marco negro que comparten el centro, el panel y el estado. */
  /* Su curva es la del panel que lleva dentro (`--cv-radius-chrome`, 11) más
   * lo que lo separa de él. */
  screen: { pad: SCREEN_PAD, radius: 11 + SCREEN_PAD },
  brand: { width: 52, height: 36 },
} as const;

/** Las curvas del tamaño completo, de `Windows-Media-Player-9.png`. */
export const PLATES = {
  /** Lo que asoma la placa base alrededor. */
  margin: PLATE_MARGIN,
  radius: 14,
  /** Canto bajo, y el hombro que sube bajo el buscador. */
  edge: 10,
  shoulder: 2,
  shoulderFrom: 252,
  shoulderTo: 212,
  /** El rincón del logo: cuánto sobresale el pie y dónde empieza. */
  footGap: GAP,
  sweepGap: GAP,
  /** La barra: honda bajo el pomo y fina a la derecha. */
  thin: 45,
  deepTo: 232,
  taperTo: 304,
  cap: 14,
  /** Alto de la fila del tiempo, encima de los mandos. */
  seekRow: 21,
} as const;

/** El saliente de la izquierda y las curvas de las esquinas. */
export const SILHOUETTE = {
  wingOut: 26,
  wingTop: 30,
  /* Cubre la columna de iconos entera más la S de abajo. */
  wingBottom: 192,
  plateY: 423,
  tab: TAB,
  /* Concéntricas con el botón de cerrar y con la punta de la barra. */
  radius: 17,
  radiusTopLeft: 18,
  radiusChrome: 17,
} as const;

/** La barra empieza donde el centro. */
const PILL_LEFT = GAP + MIN.rail + GAP;

/** Los puntos de la curva, medidos desde el borde del cuerpo. */
export const PROFILE = {
  /* La subida al saliente, corta. Acaba antes de que empiece el buscador: si no, el canto le
   * baja por encima y su aire cambia de un extremo a otro. */
  rampFromRight: 224,
  rampToRight: 184,

  bottomDeep: 440,
  deepTo: 226,
  taperTo: 290,

  sweepOffsetX: 11,
  sweepOffsetY: 11,
  /** El pie del riel, más la separación. */
  sweepTopY: 356,

  wingBlendBottom: 13,
  wingBlendTop: 10,

  plateFootX: PILL_LEFT - GAP,

  pillLeft: PILL_LEFT,
  pillRight: 701,
  pillTop: 394,
  pillGap: GAP,
  pillCap: 10,
} as const;
