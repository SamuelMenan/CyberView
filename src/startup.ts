/* Lo que hay que decidir antes de pintar nada.
 *
 * Dos cosas: cuánto mide el aparato en esta pantalla, y de qué color es.
 * Las dos tienen que estar puestas antes del primer pintado o se ven
 * cambiar.
 */

import { applyTheme, readSettings, watchSystemTheme } from "./services/settings";
import { lockToChassis, maximizeWindow, showWindow } from "./services/window";
import { readPreferredMode } from "./services/windowPreference";
import { chassisSize, LARGE_TEXT_FACTOR, scaleForScreen } from "./utils/scale";

/* Atajo de revisión: `?scale=1.75`.
 *
 * La escala sale del monitor, no del viewport, así que al revisar en
 * Chrome —cuya ventana es más pequeña que la que abre la app— el chasis
 * sale proporcionalmente demasiado grande y la comparación con la
 * referencia engaña. Esto deja fijarla a mano.
 *
 * Se ignora fuera del rango razonable: un `?scale=99` daría un chasis de
 * 72000px y una pantalla en blanco que parecería un fallo de la app. */
function forcedScale(): number | null {
  const asked = Number(new URLSearchParams(window.location.search).get("scale"));
  return Number.isFinite(asked) && asked >= 1 && asked <= 6 ? asked : null;
}

/** La escala que toca ahora mismo: este monitor y el ajuste de texto. */
function currentScale(): number {
  return (
    forcedScale() ??
    scaleForScreen(
      window.screen.width,
      window.screen.height,
      readSettings().largeText ? LARGE_TEXT_FACTOR : 1,
    )
  );
}

/**
 * Vuelve a calcular la escala y reajusta la ventana.
 *
 * Es lo que hace falta cuando el usuario enciende o apaga "texto grande",
 * y es la misma cuenta que al arrancar — solo que ahora hay una ventana
 * delante y el cambio se ve, que es justamente el punto.
 *
 * El chasis se repinta entero porque `--cv-u` decide todas las medidas.
 * En modo mínimo además la ventana crece o encoge; en completo no, y ahí
 * el efecto es que cabe menos contenido, que es el intercambio correcto.
 */
export function reapplyChassisScale(): void {
  if (typeof window === "undefined") return;

  const scale = currentScale();
  document.documentElement.style.setProperty("--cv-scale", String(scale));

  const { width, height } = chassisSize(scale);
  void lockToChassis(width, height).catch(() => {});
}

/**
 * Calcula la escala para este monitor, la aplica y ajusta la ventana.
 *
 * La parte CSS es **síncrona y va primero**: `--cv-scale` decide
 * `--cv-u`, o sea todas las medidas del programa, y aplicarla después de
 * montar repintaría el aparato entero a otro tamaño delante del usuario.
 *
 * El ajuste de ventana sí es asíncrono y puede fallar —en Chrome no hay
 * ventana que ajustar— y no pasa nada: el chasis ya está a su escala, y
 * lo único que se pierde es que la ventana lo encaje justo.
 */
export function applyChassisScale(): void {
  if (typeof window === "undefined") return;

  const scale = currentScale();
  document.documentElement.style.setProperty("--cv-scale", String(scale));

  /* El modo con el que abrir: completo salvo que el usuario lo dejara en
   * mínimo la última vez. Se hace aquí, junto a la escala, porque los dos
   * deciden el tamaño de la ventana y hacerlos por separado daría un
   * salto visible al arrancar. */
  /* El tamaño del chasis a ESTA escala, y se aplica siempre — también
   * cuando se va a maximizar.
   *
   * Antes solo se aplicaba en modo mínimo, y ahí estaba el fallo que se
   * veía al abrir: `tauri.conf.json` crea la ventana a 1285×774, que es
   * el chasis a escala 1.75, el SUELO. En un monitor de 2560 la escala
   * sale 2.75 y el chasis pide 2019×1216, así que el aparato se pintaba
   * desbordado dentro de una ventana demasiado pequeña. Si el maximizado
   * no llegaba a aplicarse, nada lo corregía: seguía roto hasta que algo
   * disparaba un `onResized` — y abrir el diálogo de carpeta es una de
   * esas cosas. De ahí el "sale mal hasta que le das a CHOOSE FOLDER".
   *
   * Ajustando siempre primero, el peor caso pasa a ser "un chasis
   * correcto sin maximizar" en vez de "un chasis roto". */
  const { width, height } = chassisSize(scale);

  const opening = lockToChassis(width, height).then(() =>
    readPreferredMode() === "full" ? maximizeWindow() : undefined,
  );

  /* Y se enseña PASE LO QUE PASE. La ventana nace oculta para que nadie
   * vea el paso intermedio; si algo de lo de arriba falla, lo correcto es
   * una ventana fea, no una ventana que no aparece — eso último parece
   * que el programa no arranca.
   *
   * El `catch` final cubre el propio `show`: fuera de Tauri no existe, y
   * ahí es donde se revisa el sistema visual. */
  settling = opening
    .catch(() => {})
    .then(() => showWindow())
    .catch(() => {});
}

/* Lo que tarda la ventana en quedarse en el modo con el que abre.
 *
 * Existe porque `useWindowMode` preguntaba "¿estás maximizada?" mientras
 * esto todavía estaba maximizándola, y la carrera la ganaba el sondeo:
 * veía `false`, deducía mínimo, y llamaba a `lockToChassis`, que fija el
 * tamaño y pone `resizable: false`. Con la ventana bloqueada, el
 * `maximize()` que venía detrás **no hace nada en Windows y no avisa** —
 * es el mismo fallo mudo contra el que ya advierte `maximizeWindow`.
 *
 * Y lo peor no era abrir en mínimo: era que el sondeo lo GUARDABA como
 * preferencia, así que a partir de ahí abría en mínimo siempre. */
let settling: Promise<void> = Promise.resolve();

/** Se resuelve cuando la ventana ya está en su modo de apertura. */
export function windowSettled(): Promise<void> {
  return settling;
}

/**
 * Pone el tema guardado y se queda escuchando al sistema.
 *
 * Antes de montar, como la escala: aplicarlo después daría el parpadeo de
 * claro-a-oscuro que tiene cualquier web mal montada, y aquí el salto es
 * el aparato entero.
 *
 * El listener no se quita nunca, y es correcto: vive lo que vive la
 * ventana. Solo hace algo mientras el tema sea `system`, que es lo que
 * decide `applyTheme` cada vez.
 *
 * El store se lee con `readSettings` y no con `useSettings.getState()`
 * para no montar el store antes de tiempo desde `main.tsx`; los dos leen
 * lo mismo, y el store se sincroniza solo cuando alguien lo use.
 */
export function applyStoredTheme(): void {
  if (typeof document === "undefined") return;

  applyTheme(readSettings().theme);
  watchSystemTheme(() => applyTheme(readSettings().theme));
}
