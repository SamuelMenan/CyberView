/* @vitest-environment jsdom */

/* La pantalla de caída, y sobre todo **cuándo no** debe aparecer.
 *
 * Con una tarjeta de 356 fotos, `ResizeObserver loop completed with
 * undelivered notifications` —un aviso de rendimiento de Chromium, no una
 * excepción— llegaba como evento `error` de `window`, pintaba una capa
 * negra a pantalla completa y no había forma de quitarla. El programa
 * parecía muerto estando vivo.
 *
 * Estas pruebas fijan las tres categorías: lo benigno se ignora, lo no
 * fatal avisa sin tapar, y lo fatal tapa.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const logProblem = vi.hoisted(() => vi.fn());
vi.mock("../services/log", () => ({ logProblem }));
import { installCrashReport, reportCrash } from "./crash";

const PANEL = "#cv-crash";

function panel(): HTMLElement | null {
  return document.querySelector(PANEL);
}

/** Dispara un `error` de `window` como lo hace el navegador. */
function fireWindowError(message: string, error?: unknown): void {
  const event = new Event("error") as Event & { message?: string; error?: unknown };
  event.message = message;
  /* Sin `error` a propósito cuando no se pasa: es justo la forma en que
   * llegan los avisos del navegador, y la señal de que nadie lanzó. */
  if (error !== undefined) event.error = error;
  window.dispatchEvent(event);
}

beforeEach(() => {
  document.body.innerHTML = "";
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

it("leaves the failure in the log, with its trace", () => {
  reportCrash(new Error("boom"), "mount");
  expect(logProblem).toHaveBeenCalledWith("mount", expect.stringContaining("Error: boom"));
});

describe("installCrashReport", () => {
  /* El fallo que motivó todo esto. */
  it("ignores the ResizeObserver loop notification", () => {
    installCrashReport();

    fireWindowError("ResizeObserver loop completed with undelivered notifications.");

    expect(panel()).toBeNull();
  });

  it("ignores the older wording of the same notification", () => {
    installCrashReport();

    fireWindowError("ResizeObserver loop limit exceeded");

    expect(panel()).toBeNull();
  });

  /* Un error de verdad sí se enseña: el filtro no puede tragarse todo. */
  it("still reports a real window error", () => {
    installCrashReport();

    fireWindowError("boom", new Error("boom"));

    expect(panel()).not.toBeNull();
    expect(panel()?.textContent).toContain("boom");
  });

  /* Y no tapa la aplicación, porque sigue viva: un error de `window` no
   * desmonta nada. */
  it("does not take over the screen for a non-fatal error", () => {
    installCrashReport();

    fireWindowError("boom", new Error("boom"));

    expect(panel()?.style.top).toBe("auto");
    expect(panel()?.textContent).toContain("CYBERVIEW HIT A PROBLEM");
    expect(panel()?.textContent).not.toContain("CYBERVIEW STOPPED");
  });

  /* Se puede cerrar. Antes no, y eso convertía una molestia en reiniciar. */
  it("can be dismissed", () => {
    installCrashReport();
    fireWindowError("boom", new Error("boom"));

    panel()?.querySelector("button")?.click();

    expect(panel()).toBeNull();
  });
});

describe("reportCrash", () => {
  /* Lo fatal —lanzar en un render o al montar— sí se come la ventana:
   * debajo no queda aplicación que tapar. */
  it("takes over the screen when it is fatal", () => {
    reportCrash(new Error("render roto"), "render");

    expect(panel()?.style.top).toBe("0px");
    expect(panel()?.textContent).toContain("CYBERVIEW STOPPED");
  });

  it("offers no way out when it is fatal", () => {
    reportCrash(new Error("render roto"), "render");

    expect(panel()?.querySelector("button")).toBeNull();
  });

  /* Una caída suele traer otras detrás, y la que importa es la primera:
   * las siguientes se añaden debajo en vez de pisarla. */
  it("keeps the first crash and appends the rest", () => {
    reportCrash(new Error("la primera"), "render");
    reportCrash(new Error("la segunda"), "render");

    const text = panel()?.textContent ?? "";
    expect(text).toContain("la primera");
    expect(text).toContain("la segunda");
    expect(text.indexOf("la primera")).toBeLessThan(text.indexOf("la segunda"));
  });
});
