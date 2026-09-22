import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import "./ShellFrame.css";

import { clearWindowShape, flattenPath, setWindowShape } from "../services/shape";
import { clientOffset } from "../services/window";
import type { WindowMode } from "../hooks/useWindowMode";

/* ═══════════════════════════════════════════════════════════════════════
 * ShellFrame — la carcasa de CyberView.
 *
 * Esta pieza NO es temporal. StyleSample se borra en la sesión 5; esto se
 * queda, porque es el marco de la ventana. Es presentación pura: no llama
 * a invoke(), no lee strings.ts, no sabe qué hay dentro de ella.
 *
 * Dibuja TRES figuras, y las tres salen del mismo perfil
 * ──────────────────────────────────────────────────────
 *   1. la silueta (= placa base), que lleva el contorno de 1px
 *   2. la placa superior, más oscura, con su sombra sobre la base
 *   3. la barra de transporte
 *
 * El canto superior es un PLATILLO. Baja desde la esquina superior
 * izquierda, corre por un fondo plano a 15du y vuelve a subir a 0 en el
 * hombro derecho, el que queda sobre el panel de tarjeta:
 *
 *   x(du):  13   35   81  138  195…424  481  538  595…
 *   y(du):   5  7.4 11.4 14.3     15.4 13.7    4    0
 *
 * El canto INFERIOR tampoco es recto. La barra de transporte es alta a la
 * izquierda —envuelve el botón de play— se estrecha hacia la mitad y
 * sigue fina hasta el final; y el marco la acompaña, corriendo siempre
 * 11du por debajo. Por eso los tres trazados comparten `taperRun`: si el
 * perfil del marco y el de la barra fueran definiciones separadas, se
 * despegarían al primer retoque.
 *
 * Y en la esquina inferior izquierda los cantos de las DOS placas se
 * separan: arrancan juntos en (20, 381), la silueta se descuelga enseguida
 * y corre casi plana mientras la superior se queda arriba y se desploma al
 * final, y se vuelven a juntar en (71, 426). El hueco entre las dos es la
 * cuña de placa base que asoma por debajo — el pie de la carcasa.
 *
 * Nota de método: todo esto está medido sobre
 * referencias/referenciacontraste.jpg, que es la misma pantalla sobre
 * fondo amarillo. Sobre el escritorio oscuro de referenciafinal.jpg el
 * marco azul y el fondo se confunden, y ahí leí mal el canto inferior dos
 * veces seguidas — primero como recto, luego como una panza pequeña.
 *
 * Por qué se dibuja con <path> y no con cajas de CSS
 * ──────────────────────────────────────────────────
 * Nada de esto se puede expresar con border-radius: ni el platillo, ni el
 * estrechamiento, ni los dos barridos, ni el saliente izquierdo. Y las
 * tres figuras tienen que compartir un contorno único que las rodee. Con
 * un solo trazado eso sale gratis.
 *
 * Por qué hace falta medir
 * ────────────────────────
 * El atributo `d` quiere números absolutos. El ancho y el alto los pone la
 * ventana; el resto son medidas fijas que viven en tokens CSS. Se mide la
 * caja con un ResizeObserver y los tokens con la sonda de --cv-u.
 * ═══════════════════════════════════════════════════════════════════════ */

const GEOMETRY = [
  "--cv-u",
  "--cv-wing-out",
  "--cv-wing-top",
  "--cv-wing-bottom",
  "--cv-plate-y",
  "--cv-scoop",
  "--cv-radius-shell",
  "--cv-radius-shell-tl",
  "--cv-radius-chrome",
] as const;

type GeometryToken = (typeof GEOMETRY)[number];
type Geometry = Record<GeometryToken, number>;
type Frame = { w: number; h: number; geo: Geometry };

/**
 * Si dos medidas del chasis son la misma.
 *
 * Un `ResizeObserver` dispara también cuando el resultado no cambia, y
 * recalcular la silueta entera —dos docenas de segmentos de `<path>` y un
 * `SetWindowRgn`— para llegar al mismo dibujo es trabajo tirado en cada
 * fotograma de un arrastre.
 */
function sameFrame(a: Frame | null, b: Frame): boolean {
  if (a === null) return false;
  if (a.w !== b.w || a.h !== b.h) return false;

  /* Los tokens se comparan uno a uno: son los que cambian con el ajuste
   * de texto grande sin que la ventana se mueva. */
  return (Object.keys(b.geo) as (keyof Geometry)[]).every((key) => a.geo[key] === b.geo[key]);
}

/* Perfil de la silueta, en unidades de diseño. Vive aquí y no en tokens a
 * propósito: son puntos de una curva que solo dibuja este archivo, y que
 * ningún otro elemento tiene que igualar. Los tokens están reservados para
 * las medidas que el layout TAMBIÉN usa — --cv-plate-y, por ejemplo, la
 * necesita la barra de transporte para montarse a caballo sobre el canto. */
const PROFILE = {
  /* Borde superior. Las x de la izquierda se miden desde el borde del
   * cuerpo; las de la derecha, desde el borde derecho, para que al
   * ensanchar la ventana se estire el fondo del platillo y no el hombro,
   * que está anclado al panel de tarjeta. */
  scoopFrom: 195,
  rampFromRight: 284,
  rampToRight: 113,
  /* ── Canto inferior ──────────────────────────────────────────────
   * Medido sobre referencias/referenciacontraste.jpg, que es la misma
   * pantalla sobre fondo amarillo. Ahí el contorno es inequívoco; sobre
   * el escritorio oscuro de referenciafinal.jpg el marco azul y el fondo
   * se confunden y yo lo leí mal dos veces seguidas.
   *
   * El gesto: la barra de transporte es ALTA a la izquierda, se estrecha
   * hacia la mitad y sigue fina hasta el final; y el marco la acompaña,
   * corriendo siempre ~11du por debajo de ella. No es una barra de altura
   * constante metida en un marco recto.
   *
   *   pildora   body 110…240 → alto 39du    body 293…700 → alto 22du
   *   marco     body 110…240 → y 440        body 293…708 → y 423
   *
   * Comprobado en las dos imágenes: la transición cae entre body 240 y
   * 293 en referenciafinal y entre 230 y 299 en referenciacontraste. */
  bottomFlat: 423,
  bottomDeep: 440,
  deepFrom: 105,
  deepTo: 226,
  taperTo: 290,
  /* Donde el canto inferior deja de ser canto y empieza la esquina.
   * Tiene que coincidir con sweepX o aparece un escalón. */
  capFrom: 62,

  /* ── Esquina inferior izquierda ──────────────────────────────────
   * Son DOS cantos —el de la silueta y, por encima, el de la placa
   * superior— y encierran entre ellos la cuña de placa base que asoma
   * por debajo: el pie de la carcasa.
   *
   * Canto de la SILUETA, medido fila a fila sobre el fondo amarillo
   * (que es donde el contorno no admite discusión):
   *
   *   y:    349  366  373  380  390  400  411  418  421  423
   *   body:   0  3.7  7.7 16.6 20.6 24.6 30.3 38.6 47.8   62
   *
   * Es una S MUY larga: sale horizontal del canto inferior en body 62,
   * cruza un tramo diagonal de casi 40du y llega vertical al canto
   * izquierdo en y=349. Un solo cúbico no puede tener a la vez la
   * tangente horizontal corta de abajo y la vertical larga de arriba —
   * lo probé y se desviaba 15du a media curva. Van dos, empalmados en la
   * rodilla con tangente común, que es lo que quita el codo. */
  sweepX: 62,
  sweepTopY: 349,
  kneeX: 20,
  kneeY: 390,
  /* Dirección de la tangente en la rodilla, tomada de los puntos
   * medidos a cada lado (body 22→394 y 18→383). */
  kneeDX: 4,
  kneeDY: 11,
  kneeK: 0.35,
  sweepC1: 0.72,
  sweepC2: 0.55,

  /* Media altura de las dos S que unen el saliente con el cuerpo. La de
   * abajo es más larga que la de arriba, como en la referencia. */
  wingBlendBottom: 13,
  wingBlendTop: 10,

  /* Canto de la placa superior en esa esquina. Los dos controles van
   * bajos porque la curva medida va muy por encima de su cuerda: recta,
   * a body 55 daría 412; medida da 395. */
  plateFootX: 71,
  plateFootY: 426,
  plateC1X: 68,
  plateC1Y: 407,
  plateC2X: 45,
  plateC2Y: 381,
  plateRiseX: 20,
  plateRiseY: 381,
  /* Aqui vivia `plateEdgeY: 379`: hasta donde bajaba el canto izquierdo
   * de la placa superior. Se ha borrado porque describia el mismo canto
   * que `sweepTopY` y no coincidia con el — y el que sobraba era este,
   * porque la silueta es la que recorta la ventana. Ahora la placa
   * termina donde termina la silueta y no hay dos versiones. */

  /* La barra de transporte. Se dibuja AQUÍ y no en CSS porque su canto
   * inferior es el mismo perfil que el del marco, desplazado 11du: si
   * fueran dos definiciones distintas se separarían al primer retoque.
   * .chrome queda como caja de posición para los controles, sin fondo. */
  pillLeft: 85,
  pillRight: 700,
  pillTop: 390,
  pillGap: 11,
  pillCap: 10,
} as const;

/* Un custom property NO se puede leer con getPropertyValue y esperar
 * píxeles: computa a su valor sustituido pero sin evaluar, así que
 * --cv-wing-out devolvería la cadena "calc(26 * calc(1rem / 11))". Para
 * obtener píxeles reales hay que aplicar el token a un elemento y dejar
 * que el motor lo resuelva. Mismo truco que useMeasuredMetrics en
 * StyleSample.tsx, que es donde se descubrió. */
function measureGeometry(): Geometry {
  const probe = document.createElement("div");
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  probe.style.pointerEvents = "none";
  document.body.appendChild(probe);

  const out = {} as Geometry;
  for (const token of GEOMETRY) {
    probe.style.height = `var(${token})`;
    out[token] = Number.parseFloat(getComputedStyle(probe).height) || 0;
  }

  probe.remove();
  return out;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

/* Redondeo a centésimas: el `d` se regenera en cada resize y no hace falta
 * arrastrar diecisiete decimales de coma flotante por el DOM. */
function n(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function arc(rx: number, ry: number, sweep: 0 | 1, x: number, y: number) {
  return `A${n(rx)} ${n(ry)} 0 0 ${sweep} ${n(x)} ${n(y)}`;
}

function cubic(
  c1x: number, c1y: number,
  c2x: number, c2y: number,
  x: number, y: number,
) {
  return `C${n(c1x)} ${n(c1y)} ${n(c2x)} ${n(c2y)} ${n(x)} ${n(y)}`;
}

type Parts = { outline: string; upper: string; rim: string; pill: string };

/* El chasis de tamaño COMPLETO: un rectángulo, sin más.
 *
 * WMP9 acoplado es una ventana normal, y dibujar ahí la silueta flotante
 * —con su platillo, su saliente y su barra de transporte perfilada— la
 * deja estirada sobre un contenido que ya no la pide. La silueta es del
 * modo mínimo; este modo es una caja.
 *
 * Se devuelven las cuatro partes para no cambiar la forma del tipo, pero
 * solo `outline` lleva algo: no hay platillo que rematar ni canto que
 * iluminar en un rectángulo. */
function rectPaths({ w, h }: Frame): Parts {
  if (w <= 0 || h <= 0) return { outline: "", upper: "", rim: "", pill: "" };

  // Mismo ajuste de 1px que la silueta: el trazo monta a caballo sobre la
  // línea y sin esto se recorta contra el borde de la ventana.
  const right = w - 1;
  const bottom = h - 1;

  return {
    outline: `M0 0 H${n(right)} V${n(bottom)} H0 Z`,
    upper: "",
    rim: "",
    pill: "",
  };
}

/* Recorrido horario desde la esquina superior izquierda del cuerpo. En
 * coordenadas SVG (y hacia abajo) un vértice CONVEXO recorrido en ese
 * sentido lleva sweep-flag 1; los dos filetes que unen el saliente con el
 * cuerpo son CÓNCAVOS y llevan 0. Sin esa inversión el saliente se lee
 * como una pastilla pegada por fuera en vez de como parte de la pieza. */
export function shellPaths({ w, h, geo }: Frame): Parts {
  const empty = { outline: "", upper: "", rim: "", pill: "" };
  if (w <= 0 || h <= 0) return empty;

  const u = geo["--cv-u"];
  if (u <= 0) return empty;

  /* El trazo interior de 1px se consigue dibujando a strokeWidth="2"
   * recortado contra su propio relleno (clipId). Como ya no monta a
   * caballo hacia fuera, la figura ocupa exactamente [0, w] y [0, h]
   * sin necesidad de W = w - 1 ni translate(0.5 0.5). */
  const W = w;
  const H = h;

  const x0 = geo["--cv-wing-out"];
  const rTl = geo["--cv-radius-shell-tl"];
  const rTr = geo["--cv-radius-shell"];
  const rBr = geo["--cv-radius-chrome"];
  const scoop = geo["--cv-scoop"];

  /* Ventanas pequeñas: el saliente y los radios son medidas FIJAS y a
   * partir de cierto tamaño se cruzarían. Se recortan aquí, antes de
   * entrar en el trazado: un `d` con radios que no caben no da error, da
   * una figura retorcida. */
  const blendB = PROFILE.wingBlendBottom * u;
  const blendT = PROFILE.wingBlendTop * u;
  const wingTop = clamp(geo["--cv-wing-top"], rTl + blendT, H);
  const wingBottom = clamp(
    geo["--cv-wing-bottom"],
    wingTop + blendT + blendB,
    H - blendB,
  );

  /* Puntos del platillo superior. */
  const scoopFrom = clamp(x0 + PROFILE.scoopFrom * u, x0 + rTl, W - rTr);
  const rampFrom = clamp(W - PROFILE.rampFromRight * u, scoopFrom, W - rTr);
  const rampTo = clamp(W - PROFILE.rampToRight * u, rampFrom, W - rTr);

  /* El borde superior, de izquierda a derecha, arrancando ya pasada la
   * esquina. Se reutiliza tal cual en la silueta, en la placa superior y
   * en el brillo del canto: es literalmente el mismo canto. */
  const topEdge = [
    cubic(
      x0 + rTl + (scoopFrom - x0 - rTl) * 0.3, scoop * 0.35,
      x0 + rTl + (scoopFrom - x0 - rTl) * 0.6, scoop,
      scoopFrom, scoop,
    ),
    `L${n(rampFrom)} ${n(scoop)}`,
    cubic(rampFrom + (rampTo - rampFrom) * 0.4, scoop, rampTo - (rampTo - rampFrom) * 0.3, 0, rampTo, 0),
    `L${n(W - rTr)} 0`,
  ].join("");

  /* El lado izquierdo con el saliente, de abajo hacia arriba.
   *
   * Las dos uniones del saliente con el cuerpo son S de UNA pieza, con
   * tangente vertical en los dos extremos. Antes eran arco + recta +
   * arco, y esa recta intermedia se veía como un corte seco justo debajo
   * de la última teja de iconos.
   *
   * Medido en referenciacontraste: abajo la transición recorre 26du de
   * alto (168→194) para 26du de ancho, y su punto medio cae en body −13
   * a media altura. Un cúbico con los dos controles sobre la horizontal
   * del centro da exactamente ese punto medio — no hay que ajustar nada
   * a ojo. Arriba es la misma figura sobre 20du (33.5→53.5). */
  const leftEdge = [
    cubic(x0, wingBottom, 0, wingBottom, 0, wingBottom - blendB),
    `L0 ${n(wingTop + blendT)}`,
    cubic(0, wingTop, x0, wingTop, x0, wingTop - blendT),
    `L${n(x0)} ${n(rTl + scoop)}`,
    arc(rTl, rTl, 1, x0 + rTl, scoop * 0.55),
  ].join("");

  /* x de cuerpo → x del lienzo, e y de diseño → y del lienzo. */
  const bx = (du: number) => clamp(x0 + du * u, x0, W);
  const by = (du: number) => clamp(du * u, 0, H);

  const flat = by(PROFILE.bottomFlat);
  const deep = by(PROFILE.bottomDeep);

  /* ── Canto inferior, de DERECHA a IZQUIERDA ────────────────────────
   * Del borde derecho hasta donde arranca el barrido de la esquina. Lo
   * comparten la silueta y la placa superior: bajo la barra van pegadas,
   * y solo se separan en la esquina, donde cada una barre con su propia
   * pendiente. `drop` desplaza todo el perfil hacia arriba, que es como
   * se deriva el canto de la barra de transporte (11du por encima). */
  /* El estrechamiento: del tramo fino de la derecha al grueso. Lo usan
   * los tres trazados. Los controles al 45% dejan el codo marcado arriba
   * y la entrada al fondo suave, que es como se lee en las dos
   * referencias. */
  const taperRun = (drop: number) => {
    const f = flat - drop;
    const d = deep - drop;
    return [
      `L${n(bx(PROFILE.taperTo))} ${n(f)}`,
      cubic(
        bx(PROFILE.taperTo - (PROFILE.taperTo - PROFILE.deepTo) * 0.45), f,
        bx(PROFILE.deepTo + (PROFILE.taperTo - PROFILE.deepTo) * 0.45), d,
        bx(PROFILE.deepTo), d,
      ),
    ].join("");
  };

  /* Remate izquierdo del tramo grueso. Solo lo usan la silueta y la placa:
   * la barra no llega tan a la izquierda — termina antes, en su casquete
   * redondo— así que para ella el tramo grueso sigue plano hasta el final. */
  const capRun = (drop: number) => {
    const f = flat - drop;
    const d = deep - drop;
    return [
      `L${n(bx(PROFILE.deepFrom))} ${n(d)}`,
      /* Asimétrico a propósito: el primer control se queda MUY abajo
       * (0.55) y el segundo sube de golpe cerca del final (0.15). La
       * referencia todavía está a 436 en body 81 y a 422 en body 53, así
       * que la curva se pega al fondo casi todo el recorrido y rompe al
       * final. Con los dos controles al 45% salía una S simétrica que
       * llegaba 7du demasiado arriba en body 81. */
      cubic(
        bx(PROFILE.deepFrom - (PROFILE.deepFrom - PROFILE.capFrom) * 0.55), d,
        bx(PROFILE.capFrom + (PROFILE.deepFrom - PROFILE.capFrom) * 0.15), f,
        bx(PROFILE.capFrom), f,
      ),
    ].join("");
  };

  /* Los dos barridos de la esquina inferior izquierda. El de la placa
   * superior sube mucho más, y entre los dos queda la cuña de placa base
   * que se ve en esa esquina. */
  /* Donde el canto izquierdo de la SILUETA llega a `x0`, ya recortado.
   *
   * Vive fuera de `sweep()` porque la placa superior tiene que terminar
   * en este mismo punto. Antes cada una traia su numero —la silueta 349,
   * la placa 379— y a partir de 349 la placa iba POR FUERA de la
   * silueta: 30du de placa que el recorte de la ventana corta en seco,
   * en el lado izquierdo. Dos definiciones del mismo canto y la de dentro
   * saliendose de la de fuera. */
  const sweepTop = clamp(by(PROFILE.sweepTopY), wingBottom + blendB, flat);

  const sweep = () => {
    const from = bx(PROFILE.sweepX);
    const kx = bx(PROFILE.kneeX);
    const ky = by(PROFILE.kneeY);
    const top = sweepTop;
    /* Tangente compartida en la rodilla: el control que entra y el que
     * sale son el mismo vector, uno a cada lado. */
    const tx = PROFILE.kneeDX * u * PROFILE.kneeK;
    const ty = PROFILE.kneeDY * u * PROFILE.kneeK;
    return [
      `L${n(from)} ${n(flat)}`,
      cubic(
        from - (from - kx) * PROFILE.sweepC1, flat,
        kx + tx, ky + ty,
        kx, ky,
      ),
      cubic(
        kx - tx, ky - ty,
        x0, top + (ky - top) * PROFILE.sweepC2,
        x0, top,
      ),
      /* Esta recta hace falta: leftEdge arranca con la S del saliente, que
       * espera venir de (x0, wingBottom + blendB). Sin ella recibía como
       * origen el final del barrido y salía un lóbulo por la izquierda. */
      `L${n(x0)} ${n(wingBottom + blendB)}`,
    ].join("");
  };

  /* ── Silueta: el contorno exterior, que es el de la PLACA BASE ────── */
  const outline = [
    `M${n(x0 + rTl)} ${n(scoop * 0.55)}`,
    topEdge,
    arc(rTr, rTr, 1, W, rTr),
    `L${n(W)} ${n(flat - rBr)}`,
    arc(rBr, rBr, 1, W - rBr, flat),
    taperRun(0),
    capRun(0),
    sweep(),
    leftEdge,
    "Z",
  ].join("");

  /* ── Placa superior ──────────────────────────────────────────────
   * Comparte todo con la silueta menos la esquina inferior izquierda,
   * donde se queda arriba y deja ver la placa base por debajo. */
  const footX = bx(PROFILE.plateFootX);
  const footY = by(PROFILE.plateFootY);
  const plateC1x = bx(PROFILE.plateC1X);
  const plateC1y = by(PROFILE.plateC1Y);

  const upper = [
    `M${n(x0 + rTl)} ${n(scoop * 0.55)}`,
    topEdge,
    arc(rTr, rTr, 1, W, rTr),
    `L${n(W)} ${n(flat)}`,
    taperRun(0),
    /* Hasta el pie va pegada a la silueta: aquí todavía no hay cuña.
     *
     * El control de entrada al pie NO se elige a ojo: es el reflejo del
     * control de salida, escalado. Dos cúbicos que se encuentran en un
     * punto solo empalman sin codo si sus controles a cada lado son
     * colineales con él, y aquí se encuentran en mitad de una curva muy
     * cerrada — era el codo que se veía en la esquina. */
    `L${n(bx(PROFILE.deepFrom))} ${n(deep)}`,
    cubic(
      bx(PROFILE.deepFrom - 10), deep,
      footX + (footX - plateC1x) * 0.32, footY + (footY - plateC1y) * 0.32,
      footX, footY,
    ),
    /* Y aquí se separa: sube de golpe y luego corre tendida. */
    cubic(
      plateC1x, plateC1y,
      bx(PROFILE.plateC2X), by(PROFILE.plateC2Y),
      bx(PROFILE.plateRiseX), by(PROFILE.plateRiseY),
    ),
    /* Y muere en el MISMO punto que la silueta, no en uno propio.
     *
     * Aqui habia un `plateEdgeY` de 379du. La cuna de placa base tiene
     * que asomar por DEBAJO de esta placa, o sea que esta va siempre por
     * encima; con 379 contra los 349 de la silueta iba por debajo, que es
     * ir por fuera. Las dos convergen ahora en `sweepTop` y la cuna sale
     * de la separacion entre las dos curvas, que es de donde tiene que
     * salir — no de dos numeros que se contradicen. */
    `L${n(x0)} ${n(sweepTop)}`,
    `L${n(x0)} ${n(wingBottom + blendB)}`,
    leftEdge,
    "Z",
  ].join("");

  /* ── Barra de transporte ───────────────────────────────────────────
   * Su canto inferior es el del marco subido --pillGap, así que hereda
   * la misma panza: alta a la izquierda, fina a la derecha. */
  const pillGap = PROFILE.pillGap * u;
  const cap = PROFILE.pillCap * u;
  const pl = bx(PROFILE.pillLeft);
  const pr = bx(PROFILE.pillRight);
  const pt = by(PROFILE.pillTop);
  const pbFlat = flat - pillGap;
  const pbDeep = deep - pillGap;

  const pill =
    pr - pl < 4 * cap || pbFlat - pt < 2 * cap
      ? ""
      : [
          `M${n(pl + cap)} ${n(pt)}`,
          `L${n(pr - cap)} ${n(pt)}`,
          arc(cap, cap, 1, pr, pt + cap),
          `L${n(pr)} ${n(pbFlat - cap)}`,
          arc(cap, cap, 1, pr - cap, pbFlat),
          taperRun(pillGap),
          `L${n(pl + cap)} ${n(pbDeep)}`,
          arc(cap, cap, 1, pl, pbDeep - cap),
          `L${n(pl)} ${n(pt + cap)}`,
          arc(cap, cap, 1, pl + cap, pt),
          "Z",
        ].join("");

  /* El brillo del canto superior. Es el MISMO trazado del borde, no una
   * aproximación: se dibuja desplazado 1px hacia abajo con un transform,
   * así sigue el platillo curva a curva. La primera versión usaba un
   * segmento recto y se despegaba del canto a mitad de recorrido.
   *
   * Y ahora **entra en las dos esquinas** en vez de empezar y terminar
   * en ellas.
   *
   * Antes iba de `x0 + rTl` a `W - rTr`, o sea justo de esquina a
   * esquina: por el tramo recto se veían DOS líneas —el contorno oscuro y
   * este filo claro— y al llegar a la curva el filo desaparecía de golpe,
   * con su casquete redondo y todo. El canto parecía cortado, y el borde
   * parecía cambiar de aspecto a mitad de recorrido. Se ve sobre todo en
   * oscuro, donde el filo contrasta mucho más con la placa.
   *
   * Metiéndolo por los dos arcos se arregla solo, y por un motivo bonito:
   * el desplazamiento es 1px hacia ABAJO, que sobre el canto horizontal
   * es 1px hacia dentro, pero según la curva se endereza deja de serlo, y
   * al llegar al lateral vale cero — el filo se funde con el contorno en
   * vez de terminar. La transición no hay que dibujarla, sale de la
   * geometría. */
  const rim = [
    `M${n(x0)} ${n(rTl + scoop)}`,
    arc(rTl, rTl, 1, x0 + rTl, scoop * 0.55),
    topEdge,
    arc(rTr, rTr, 1, W, rTr),
  ].join("");

  return { outline, upper, rim, pill };
}

export default function ShellFrame({
  children,
  className,
  mode = "min",
  fullscreen = false,
}: {
  children?: ReactNode;
  className?: string;
  /** Cuál de los dos modos se dibuja. Por defecto el de la silueta. */
  mode?: WindowMode;
  /**
   * La ventana ocupa la pantalla entera.
   *
   * Es aparte de `mode` porque no es un tercer modo: es el visor tapando
   * al chasis un rato. Hace dos cosas, y las dos por el mismo motivo —la
   * ventana ya no tiene la forma ni el tamaño de la skin—: publica
   * `data-fullscreen`, que es lo que sube el escenario por encima de todo
   * en CSS, y **quita el recorte**: la región es de Win32 y no se entera
   * de que la ventana ha crecido a un monitor entero, así que un vídeo a
   * pantalla completa saldría recortado con la forma del chasis
   * —platillo y saliente incluidos— sobre el escritorio.
   */
  fullscreen?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const outlineRef = useRef<SVGPathElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);

  /* useId y no cadenas fijas: si algún día hay dos carcasas en pantalla
   * (una vista previa, un about) compartirían los id de <defs> y la
   * segunda ganaría en silencio. Los dos puntos que mete React se quitan
   * porque estos id acaban dentro de un url(#…) de SVG. */
  /* El modo se deriva UNA vez y de un solo sitio. Antes entraba como un
   * `shaped` aparte y el CSS lo adivinaba por su lado con
   * `:has(.shell-menubar)` —es decir, preguntando si existe un
   * componente— así que la forma dibujada, el recorte de la ventana y las
   * medidas del layout podían discrepar sin que nada fallara. Ahora sale
   * `data-mode` en `.shell` y las tres cosas leen ese. */
  const shaped = mode === "min";

  const uid = useId().replace(/:/g, "");
  const gradTop = `cv-top-${uid}`;
  const gradBase = `cv-base-${uid}`;
  const gradPill = `cv-pill-${uid}`;
  const clipId = `cv-clip-${uid}`;
  const shadowId = `cv-shadow-${uid}`;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    /* La geometría se remide en cada callback en vez de una sola vez al
     * montar. Ya no es teoría: el ajuste de texto grande de Settings
     * cambia --cv-scale, y con él todos los tokens, sin que la ventana
     * cambie de tamaño. */
    let pending = 0;

    /* Fuera del callback del observer, y esto es el arreglo.
     *
     * Medir aquí dentro es lo que producía
     * `ResizeObserver loop completed with undelivered notifications`:
     * `measureGeometry` escribe y lee estilo doce veces seguidas —doce
     * reflows forzados— y después `setFrame` cambia la silueta, o sea el
     * tamaño de lo que el propio observer está mirando. Chromium se
     * queda sin poder entregar las notificaciones dentro del fotograma y
     * lo avisa con un evento `error` en `window`, que la pantalla de
     * caída tomaba por una muerte.
     *
     * Con `requestAnimationFrame` el callback vuelve en el acto y la
     * medición ocurre en el fotograma siguiente, que es cuando ya no hay
     * nada que entregar. */
    const read = () => {
      if (pending !== 0) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        const box = el.getBoundingClientRect();
        const next = { w: box.width, h: box.height, geo: measureGeometry() };

        /* Y si no ha cambiado nada, no se repinta. Un resize que devuelve
         * las mismas medidas —y son la mayoría— no tiene por qué
         * recalcular la silueta entera. */
        setFrame((prev) => (sameFrame(prev, next) ? prev : next));
      });
    };

    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);

    return () => {
      observer.disconnect();
      if (pending !== 0) cancelAnimationFrame(pending);
    };
  }, []);

  const parts = frame ? (shaped ? shellPaths(frame) : rectPaths(frame)) : null;
  const u = frame?.geo["--cv-u"] ?? 1;

  /* Recortar la ventana a la silueta.
   *
   * Con `transparent: true` la ventana seguiría siendo un rectángulo: se
   * vería el escritorio por los píxeles alfa, pero la caja estaría ahí y
   * capturaría los clics de la zona vacía. `SetWindowRgn` la recorta de
   * verdad, como hacían las skins de WMP en 2002.
   *
   * Se rehace en cada cambio de tamaño porque el trazado cambia con él.
   * Si falla, la ventana se queda rectangular: es feo, pero no impide
   * usar el programa, así que no se interrumpe a nadie por esto. */
  useEffect(() => {
    /* A tamaño completo la ventana vuelve a ser una caja: mantener la
     * silueta la dejaría estirada y recortada sobre un contenido que ya
     * no la necesita. Y a pantalla completa, lo mismo por otra razón: ver
     * `fullscreen` arriba. */
    if (!shaped || fullscreen) {
      void clearWindowShape().catch(() => {});
      return;
    }

    const path = outlineRef.current;
    if (path === null || parts === null) return;

    /* Con el trazo interior (strokeWidth="2" recortado por clipId),
     * lo pintado termina exactamente en el trazado de la silueta.
     * Por tanto el offset es 0: la región calculada coincide de verdad
     * con los píxeles pintados en los cuatro lados a la vez. */
    const points = flattenPath(path, window.devicePixelRatio || 1, 0);
    if (points.length === 0) return;

    /* Y se desplazan al sistema de coordenadas de la VENTANA.
     *
     * `SetWindowRgn` recorta respecto a la esquina de la ventana; el
     * WebView pinta respecto a la esquina del área cliente. Con marco —y
     * Windows puede dejar uno aunque `decorations` sea `false`— los dos
     * sistemas no son el mismo, y la región queda corrida respecto a lo
     * pintado por mucho que los números de una y otra coincidan entre sí.
     *
     * Sin marco el desplazamiento es cero y esto no cambia nada. */
    let live = true;
    void clientOffset()
      .then((offset) => {
        if (!live) return;
        const shifted =
          offset.x === 0 && offset.y === 0
            ? points
            : points.map((p) => ({ x: p.x + offset.x, y: p.y + offset.y }));

        return setWindowShape(shifted);
      })
      .catch(() => {
        /* Silencioso a propósito. Fuera de Tauri —en el navegador, donde se
         * revisa el sistema visual— el comando no existe y fallar aquí
         * llenaría la consola sin que signifique nada. */
      });

    return () => {
      live = false;
    };
  }, [fullscreen, parts, shaped]);

  return (
    <div
      ref={ref}
      className={className ? `shell ${className}` : "shell"}
      data-mode={mode}
      data-fullscreen={fullscreen ? "" : undefined}
    >
      {frame && parts ? (
        <svg
          className="shell-frame"
          width={frame.w}
          height={frame.h}
          viewBox={`0 0 ${n(frame.w)} ${n(frame.h)}`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradTop} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--cv-shell-a)" />
              <stop offset="1" stopColor="var(--cv-shell-b)" />
            </linearGradient>
            <linearGradient id={gradBase} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--cv-base-a)" />
              <stop offset="1" stopColor="var(--cv-base-b)" />
            </linearGradient>
            {/* El chrome de la barra recorre mucho más que el 12% que se
                le exige al interior. CLAUDE.md lo autoriza explícitamente
                para carcasa y chrome: ese recorrido ES el gesto. */}
            <linearGradient id={gradPill} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--cv-chrome-a)" />
              <stop offset="1" stopColor="var(--cv-chrome-b)" />
            </linearGradient>

            {/* La sombra que la placa superior echa sobre la base.
                No es un drop-shadow: un drop-shadow se desplaza en UNA
                dirección y aquí la base queda expuesta en dos — por
                debajo del canto inferior y por la izquierda, donde la
                placa superior sobresale sobre la cuña ensanchada. Un
                TRAZO grueso y desenfocado sobre el propio contorno de la
                placa oscurece todo lo que queda justo por fuera de ella,
                venga por donde venga. La mitad interior del trazo la tapa
                después el relleno de la placa, y lo que se saldría por
                arriba y por los lados lo recorta la silueta. */}
            <clipPath id={clipId}>
              <path
                d={parts.outline}
                transform={shaped ? undefined : "translate(0.5 0.5)"}
              />
            </clipPath>
            <filter
              id={shadowId}
              x="-25%"
              y="-25%"
              width="150%"
              height="150%"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur stdDeviation={n(9 * u)} />
            </filter>
          </defs>

          <g transform={shaped ? undefined : "translate(0.5 0.5)"}>
            {/* 1 — placa base: es también la silueta.
                   
                   Es además el trazado del que sale la región de la
                   ventana: se mide ESTE elemento, no una copia, para que
                   lo recortado y lo dibujado no puedan discrepar.
                   En modo mínimo el contorno se dibuja en el paso 5 como
                   trazo interior (strokeWidth=2 recortado con clipId). */}
            <path
              ref={outlineRef}
              data-shell-outline="true"
              d={parts.outline}
              /* A tamaño completo se rellena con la placa SUPERIOR, no con
                 la base. La base es el azul claro que en el modo mínimo
                 asoma por debajo de la otra en la esquina inferior
                 izquierda; es más clara justo para eso. Sin placa superior
                 que la tape —a tamaño completo `upper` viene vacío— pintaba
                 el aparato entero de ese lila, dos tonos por encima del
                 chasis de la referencia. */
              fill={`url(#${shaped ? gradBase : gradTop})`}
              stroke={shaped ? undefined : "var(--cv-shell-edge)"}
              strokeWidth={shaped ? undefined : "1"}
            />
          </g>
          <g clipPath={`url(#${clipId})`}>
            <g transform={shaped ? undefined : "translate(0.5 0.5)"}>
              {/* 2 — la sombra, y encima la placa superior que tapa su
                     mitad interior. A tamaño completo no hay platillo que
                     rematar, así que `upper` viene vacío y estas dos se
                     omiten: un `<path>` sin `d` pinta nada, pero el filtro
                     de desenfoque se evalúa igual y cuesta. */}
              {parts.upper ? (
                <>
                  <path
                    d={parts.upper}
                    fill="none"
                    stroke="var(--cv-plate-shadow)"
                    strokeWidth={n(34 * u)}
                    filter={`url(#${shadowId})`}
                  />
                  <path d={parts.upper} fill={`url(#${gradTop})`} />
                </>
              ) : null}
              {/* 3 — la barra de transporte, con la misma sombra: es una
                     pieza puesta ENCIMA de la carcasa, no embutida. */}
              {parts.pill ? (
                <>
                  <path
                    d={parts.pill}
                    fill="none"
                    stroke="var(--cv-plate-shadow)"
                    strokeWidth={n(10 * u)}
                    filter={`url(#${shadowId})`}
                  />
                  <path
                    d={parts.pill}
                    fill={`url(#${gradPill})`}
                    stroke="var(--cv-shell-edge)"
                    strokeWidth="1"
                  />
                </>
              ) : null}
            </g>
            {/* 4 — brillo del canto superior, 1px por dentro. Vacío a
                   tamaño completo: un rectángulo no tiene canto curvo que
                   iluminar. */}
            <g transform={shaped ? "translate(0 1)" : "translate(0.5 1.5)"}>
              <path
                d={parts.rim}
                fill="none"
                stroke="var(--cv-shell-rim)"
                strokeWidth="1"
                strokeLinecap="round"
              />
            </g>
          </g>
          {/* 5 — el contorno se repasa por encima de todo:
                  En modo mínimo se recorta contra su propio clipPath con
                  strokeWidth="2" para quedar exactamente 1px por dentro del
                  trazado, coincidiendo con la región sin desvío de medio píxel.
                  En modo completo conserva el trazo de 1px a caballo. */}
          {shaped ? (
            <path
              d={parts.outline}
              fill="none"
              stroke="var(--cv-shell-edge)"
              strokeWidth="2"
              clipPath={`url(#${clipId})`}
            />
          ) : (
            <g transform="translate(0.5 0.5)">
              <path
                d={parts.outline}
                fill="none"
                stroke="var(--cv-shell-edge)"
                strokeWidth="1"
              />
            </g>
          )}
        </svg>
      ) : null}
      {children}
    </div>
  );
}
