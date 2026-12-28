/* Lo que puede romperse de verdad en la fachada de unidades: qué cuenta
 * como tarjeta, y que el evento llegue al llamante.
 *
 * Tauri se sustituye por un doble, igual que en `scan.test.ts` y por el
 * mismo motivo: `listen` e `invoke` solo existen dentro del WebView. Lo
 * que se prueba es nuestra lógica, nunca la de Tauri.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Drive } from "../types/media";

const invoke = vi.fn();
const listen = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: (...args: unknown[]) => listen(...args) }));

const { cameraCards, listDrives, subscribeToDrives } = await import("./drives");
const { DRIVE_EVENTS } = await import("../types/ipc");

function drive(patch: Partial<Drive> = {}): Drive {
  return {
    mount: "E:\\",
    label: null,
    total: 4_005_527_552,
    available: 1_000_000_000,
    removable: true,
    hasDcim: true,
    ...patch,
  };
}

beforeEach(() => {
  invoke.mockReset();
  listen.mockReset();
});

describe("cameraCards", () => {
  /* La regla de SPEC §27: *do not assume every removable drive is a
   * camera*. Un pendrive es extraíble y no es una tarjeta. */
  it("leaves out a removable drive with no DCIM", () => {
    const usb = drive({ mount: "F:\\", hasDcim: false });

    expect(cameraCards([usb])).toEqual([]);
  });

  /* Y el simétrico: el disco del sistema tiene carpetas de fotos y no es
   * una tarjeta. Rust ya no mira el DCIM en lo fijo, pero la interfaz no
   * debe depender de eso para acertar. */
  it("leaves out a fixed drive even if it claims a DCIM", () => {
    const system = drive({ mount: "C:\\", removable: false, hasDcim: true });

    expect(cameraCards([system])).toEqual([]);
  });

  it("keeps a removable drive with a DCIM", () => {
    const card = drive();

    expect(cameraCards([card])).toEqual([card]);
  });

  it("keeps the order it was given, so the panel does not jump", () => {
    const e = drive({ mount: "E:\\" });
    const f = drive({ mount: "F:\\" });

    expect(cameraCards([e, f]).map((d) => d.mount)).toEqual(["E:\\", "F:\\"]);
  });
});

describe("listDrives", () => {
  it("asks Rust and returns what it says", async () => {
    const card = drive();
    invoke.mockResolvedValue([card]);

    await expect(listDrives()).resolves.toEqual([card]);
    expect(invoke).toHaveBeenCalledWith("list_drives");
  });

  /* El rechazo sale normalizado a `CvErrorPayload`, como el resto de la
   * fachada: una vista nunca debe ver la forma cruda de un rechazo. */
  it("normalises a rejection", async () => {
    invoke.mockRejectedValue({ code: "unexpected", message: "Something went wrong." });

    await expect(listDrives()).rejects.toMatchObject({ code: "unexpected" });
  });
});

describe("subscribeToDrives", () => {
  it("hands the payload's drives to the handler", async () => {
    /* En un objeto y no en un `let`: asignarlo dentro del callback deja
     * que TypeScript estreche la variable a `never` y el disparo de abajo
     * deje de compilar. */
    const captured: { fire?: (e: { payload: unknown }) => void } = {};
    listen.mockImplementation((_name: string, handler: (e: { payload: unknown }) => void) => {
      captured.fire = handler;
      return Promise.resolve(vi.fn());
    });

    const seen: Drive[][] = [];
    await subscribeToDrives((drives) => seen.push(drives));

    expect(listen).toHaveBeenCalledWith(DRIVE_EVENTS.changed, expect.any(Function));

    const card = drive();
    captured.fire?.({ payload: { drives: [card] } });

    expect(seen).toEqual([[card]]);
  });

  it("gives back the unlisten so the caller can drop it", async () => {
    const off = vi.fn();
    listen.mockResolvedValue(off);

    const unlisten = await subscribeToDrives(() => {});
    unlisten();

    expect(off).toHaveBeenCalledOnce();
  });
});
