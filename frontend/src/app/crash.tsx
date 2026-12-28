import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

import { logProblem } from "../services/log";

/* ═══════════════════════════════════════════════════════════════════════
 * La pantalla de caída.
 *
 * # Por qué existe
 *
 * Porque una ventana sin marco de sistema **no sabe decir que se ha
 * roto**. Cuando el árbol de React lanza, React desmonta todo, y lo que
 * queda es el fondo del `body` recortado por la región de la silueta: una
 * mancha del color del chasis, sin un solo píxel de información. La
 * consola tampoco está — en una ventana de Tauri no hay barra de
 * direcciones ni consola a la vista.
 *
 * Ya pasó una vez con el canto y costó horas: se discutía sobre capturas
 * de algo que no decía nada. La respuesta entonces fue el panel de
 * Ctrl+Shift+E; esta es la misma idea para el caso en que no queda ni
 * aplicación que preguntar. Una captura de la ventana vuelve a ser una
 * prueba.
 *
 * # Qué merece tapar la aplicación y qué no
 *
 * Esto empezó tapándolo todo, y con una tarjeta de 356 fotos apareció el
 * fallo: Chromium avisa de `ResizeObserver loop completed with
 * undelivered notifications` cuando el callback de un observer provoca
 * otro cambio de tamaño en el mismo fotograma. **No es una excepción y no
 * rompe nada** — pero llegaba como un evento `error` de `window`, se
 * pintaba la pantalla negra, y no había forma de quitarla. Un aviso
 * inofensivo mataba visualmente el programa.
 *
 * De ahí la separación:
 *
 * - **Benigno**: se ignora. Solo a la consola.
 * - **No fatal** — un error de `window` o una promesa rechazada: por
 *   definición la aplicación sigue viva y pintando, así que taparla sería
 *   mentir. Va una tira al pie, que se cierra.
 * - **Fatal** — lanzar en un render o al montar: ahí no queda aplicación
 *   debajo y el panel a pantalla completa es lo único que queda.
 *
 * # Por qué son dos mecanismos y no uno
 *
 * Un `ErrorBoundary` solo ve lo que lanza DENTRO de un render. No ve un
 * módulo que revienta al cargarse —ahí el boundary ni llega a montarse— ni
 * una promesa rechazada sin capturar. Esos dos son justo los que dejan la
 * ventana negra desde el primer segundo, así que hay además dos oyentes en
 * `window`. El panel lo pinta el mismo código en los tres casos.
 *
 * # Por qué no usa nada del sistema visual
 *
 * Ni tokens, ni `strings.ts`, ni una hoja de estilos: cualquiera de esas
 * cosas puede ser precisamente la que ha fallado. Todo va en línea y en
 * inglés literal, como en `dev/fixture.ts`. Es una superficie de
 * diagnóstico, no una pantalla del producto — por eso tampoco pasa por la
 * regla de `CLAUDE.md` de no enseñar mensajes técnicos: aquí el mensaje
 * técnico ES lo único útil que queda por enseñar.
 * ═══════════════════════════════════════════════════════════════════════ */

const PANEL_ID = "cv-crash";

/**
 * Avisos del navegador que no son fallos.
 *
 * `ResizeObserver loop…` lo emite Chromium cuando un callback de
 * `ResizeObserver` provoca otro cambio de tamaño antes de que termine el
 * fotograma. Es una nota de rendimiento, no una excepción: nada ha
 * lanzado, nada se ha desmontado, y el siguiente fotograma lo resuelve.
 *
 * Se filtran por mensaje y no por tipo porque el navegador no da otra
 * cosa: llegan como un `ErrorEvent` **sin `error`**, que es justamente la
 * señal de que nadie lanzó nada.
 */
const BENIGN = [
  "ResizeObserver loop completed with undelivered notifications",
  "ResizeObserver loop limit exceeded",
];

function isBenign(message: unknown): boolean {
  return typeof message === "string" && BENIGN.some((known) => message.includes(known));
}

function lines(error: unknown): string[] {
  if (error instanceof Error) {
    /* El `stack` de V8 ya empieza por "Nombre: mensaje", así que ponerlo
     * otra vez lo repetiría. Sin stack se compone a mano. */
    const stack = error.stack;
    if (typeof stack === "string" && stack.length > 0) return stack.split("\n");
    return [`${error.name}: ${error.message}`];
  }
  return [String(error)];
}

/**
 * Pinta el panel. Es idempotente: una caída suele traer varias detrás, y
 * lo que interesa es la PRIMERA — la que las causó. Las siguientes se
 * añaden debajo en vez de pisarla.
 */
export function reportCrash(error: unknown, where: string, fatal = true): void {
  if (typeof document === "undefined") return;

  /* Antes que pintar: el panel se cierra con la ventana, el registro no. */
  void logProblem(where, lines(error).join("\n"));

  let panel = document.getElementById(PANEL_ID);
  if (panel === null) {
    panel = document.createElement("div");
    panel.id = PANEL_ID;
    panel.style.cssText = [
      "position:fixed",
      "left:0",
      "right:0",
      /* Fatal: se come la ventana, porque debajo no queda nada.
       * No fatal: una tira al pie, porque debajo sigue habiendo
       * aplicación y taparla sería peor que el propio fallo. */
      fatal ? "top:0" : "top:auto",
      "bottom:0",
      fatal ? "" : "max-height:40%",
      "z-index:2147483647",
      "margin:0",
      "padding:16px 18px",
      "overflow:auto",
      "background:#0B0F1C",
      "color:#E8EDF7",
      "font:12px/1.5 Consolas,monospace",
      "white-space:pre-wrap",
      "word-break:break-word",
      fatal ? "" : "border-top:1px solid #FFB13C",
      /* Se puede seleccionar y copiar: el chasis apaga la selección en
       * `body`, y aquí copiar el texto es medio arreglo. */
      "user-select:text",
      "-webkit-user-select:text",
    ]
      .filter((rule) => rule !== "")
      .join(";");

    const title = document.createElement("div");
    title.textContent = fatal ? "CYBERVIEW STOPPED" : "CYBERVIEW HIT A PROBLEM";
    title.style.cssText = "color:#FFB13C;font-size:14px;margin-bottom:10px";
    panel.appendChild(title);

    /* Cerrable cuando no es fatal. Antes no había forma de quitar esto, y
     * con un aviso inofensivo detrás eso convertía una molestia en un
     * reinicio. Si es fatal no se ofrece: no hay nada a lo que volver. */
    if (!fatal) {
      const close = document.createElement("button");
      close.type = "button";
      close.textContent = "DISMISS";
      close.style.cssText =
        "position:absolute;top:12px;right:14px;background:#1B2138;color:#E8EDF7;" +
        "border:1px solid #39415F;padding:2px 10px;font:12px/1.5 Consolas,monospace;cursor:pointer";
      close.addEventListener("click", () => panel?.remove());
      panel.appendChild(close);
    }

    document.body.appendChild(panel);
  }

  const block = document.createElement("div");
  block.style.cssText = "margin-bottom:14px";
  block.textContent = [`— ${where} —`, ...lines(error)].join("\n");
  panel.appendChild(block);

  /* Y a la consola también, por si SÍ hay unas herramientas abiertas. */
  console.error(`[crash] ${where}`, error);
}

/**
 * Los dos casos que un `ErrorBoundary` no puede ver: el módulo que lanza
 * al cargarse y la promesa rechazada sin capturar. Se instala desde
 * `main.tsx` antes de montar nada.
 */
export function installCrashReport(): void {
  if (typeof window === "undefined") return;

  window.addEventListener("error", (event) => {
    /* Un aviso del navegador no es una caída. Ver `BENIGN`. */
    if (isBenign(event.message)) {
      console.warn(`[benign] ${event.message}`);
      return;
    }

    /* No fatal: un error de `window` ocurre CON la aplicación viva —el
     * árbol sigue montado y pintando— así que taparla entera sería
     * afirmar algo falso. */
    reportCrash(event.error ?? event.message, "window error", false);
  });

  window.addEventListener("unhandledrejection", (event) => {
    if (isBenign(event.reason)) return;
    reportCrash(event.reason, "unhandled rejection", false);
  });
}

/** Lo que lanza dentro de un render, que es lo que deja la ventana muda. */
export class CrashBoundary extends Component<{ children: ReactNode }, { dead: boolean }> {
  state = { dead: false };

  static getDerivedStateFromError() {
    return { dead: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    /* El árbol de componentes dice DÓNDE, que en una caída de render es
     * la mitad de la respuesta. */
    const at = info.componentStack ?? "";
    reportCrash(error, `render${at === "" ? "" : `\n${at.trim()}`}`);
  }

  render() {
    /* Se devuelve `null` y no una pantalla de repuesto: el panel ya está
     * pintado por encima de todo, y montar algo aquí correría el riesgo
     * de volver a lanzar por lo mismo. */
    return this.state.dead ? null : this.props.children;
  }
}
