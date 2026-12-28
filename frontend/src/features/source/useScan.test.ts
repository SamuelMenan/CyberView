/* @vitest-environment jsdom */

/* Lo que puede romperse de verdad en el pegamento: que arrancar un
 * origen corte el anterior.
 *
 * Es lo único de este hook que no se ve mirando el código. Los dos
 * escaneos viven en Rust y el store solo nota el resultado: sin la
 * cancelación, los lotes del recorrido viejo siguen llegando después de
 * que `startScan` haya vaciado la lista, y la cuadrícula acaba con
 * archivos de dos carpetas mezclados. Elegir carpeta lo escondía —el
 * diálogo tarda más que cualquier escaneo pequeño— y soltar algo encima
 * de una tarjeta a medio leer no lo esconde.
 *
 * # El primer test que necesita un DOM
 *
 * Los otros trece archivos son lógica pura y corren en `node`, que es más
 * rápido y no carga jsdom. Por eso el entorno se pide con la directiva de
 * arriba y no en la configuración: cambiarlo para todos costaría en cada
 * ejecución por un archivo.
 *
 * Tauri se sustituye por un doble, igual que en `services/scan.test.ts`:
 * `listen` e `invoke` solo existen dentro del WebView.
 */

import { renderHook } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
const listen = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: (...args: unknown[]) => listen(...args) }));

const { useScan } = await import("./useScan");
const { useLibrary } = await import("../../store/library");
const { disposeScanSession } = await import("../../store/scanSession");

beforeEach(async () => {
  await disposeScanSession();
  invoke.mockReset();
  listen.mockReset();
  listen.mockResolvedValue(vi.fn());
  useLibrary.getState().reset();
});

/** Los nombres de comando pedidos a Rust, en orden. */
function calls(): string[] {
  return invoke.mock.calls.map(([name]) => name as string);
}

describe("useScan", () => {
  it("does not cancel anything when nothing is running", async () => {
    invoke.mockResolvedValue("scan-1");

    const { result } = renderHook(() => useScan(() => {}));
    await act(async () => {
      await result.current.openSource("E:\\");
    });

    expect(calls()).toEqual(["scan_folder"]);
  });

  /* El caso que importa: soltar algo con una tarjeta a medio leer. */
  it("cancels the live scan before starting another", async () => {
    invoke.mockResolvedValue("scan-1");

    const { result } = renderHook(() => useScan(() => {}));
    await act(async () => {
      await result.current.openSource("E:\\");
    });

    expect(useLibrary.getState().scanId).toBe("scan-1");

    invoke.mockClear();
    invoke.mockResolvedValue("scan-2");

    await act(async () => {
      await result.current.openDropped(["F:\\holiday"]);
    });

    expect(calls()).toEqual(["cancel_scan", "open_paths"]);
    expect(invoke.mock.calls[0][1]).toEqual({ scanId: "scan-1" });
    expect(useLibrary.getState().scanId).toBe("scan-2");
  });

  /* Cancelar un escaneo que ya terminó rechaza, y eso no debe impedir
   * que el nuevo arranque. */
  it("starts the new scan even if cancelling the old one fails", async () => {
    invoke.mockResolvedValue("scan-1");

    const { result } = renderHook(() => useScan(() => {}));
    await act(async () => {
      await result.current.openSource("E:\\");
    });

    invoke.mockClear();
    invoke.mockImplementation((name: string) =>
      name === "cancel_scan" ? Promise.reject(new Error("gone")) : Promise.resolve("scan-2"),
    );

    await act(async () => {
      await result.current.openDropped(["F:\\holiday"]);
    });

    expect(useLibrary.getState().scanId).toBe("scan-2");
  });

  it("passes the dropped paths straight through", async () => {
    invoke.mockResolvedValue("scan-1");

    const { result } = renderHook(() => useScan(() => {}));
    await act(async () => {
      await result.current.openDropped(["E:\\a.jpg", "E:\\b.jpg"]);
    });

    expect(invoke).toHaveBeenCalledWith("open_paths", {
      paths: ["E:\\a.jpg", "E:\\b.jpg"],
    });
  });

  /* Si arrancar falla, el error sale por el callback y la biblioteca no
   * se queda diciendo que está escaneando algo que nunca empezó. */
  it("reports a failure to start and leaves no scan behind", async () => {
    invoke.mockRejectedValue({ code: "not-found", message: "CyberView couldn't find it." });

    const seen: { code: string }[] = [];
    const { result } = renderHook(() => useScan((e) => seen.push(e)));

    await act(async () => {
      await result.current.openSource("E:\\gone");
    });

    expect(seen).toEqual([{ code: "not-found", message: "CyberView couldn't find it." }]);
    expect(useLibrary.getState().scanId).toBeNull();
  });
});

describe("shared scan lifetime", () => {
  it("keeps listening after the initiating view unmounts and rejects old batches", async () => {
    const callbacks = new Map<string, (event: {payload:unknown})=>void>();
    const stops: ReturnType<typeof vi.fn>[] = [];
    listen.mockImplementation(async (name: string, callback: (event:{payload:unknown})=>void) => {
      callbacks.set(name,callback);const off=vi.fn();stops.push(off);return off;
    });
    invoke.mockResolvedValue("scan-a");
    const first=renderHook(()=>useScan());
    await act(async()=>{await first.result.current.openSource("E:/");});
    const oldBatch=callbacks.get("scan:batch")!;
    first.unmount();
    act(()=>oldBatch({payload:{scanId:"scan-a",items:[{id:"a"}]}}));
    expect(useLibrary.getState().items).toHaveLength(1);
    const second=renderHook(()=>useScan());
    invoke.mockResolvedValue("scan-b");
    await act(async()=>{await second.result.current.openSource("F:/");});
    expect(stops.slice(0,6).every(off=>off.mock.calls.length===1)).toBe(true);
    act(()=>oldBatch({payload:{scanId:"scan-a",items:[{id:"stale"}]}}));
    expect(useLibrary.getState().items).toHaveLength(0);
    second.unmount();
  });

  it("reports subscription errors through the same callback as command errors", async () => {
    listen.mockRejectedValue("raw IPC failure");
    const errors=vi.fn();
    const {result}=renderHook(()=>useScan(errors));
    await act(async()=>{await result.current.openSource("E:/");});
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({code:"unexpected"}));
    expect(invoke).not.toHaveBeenCalled();
  });
});
