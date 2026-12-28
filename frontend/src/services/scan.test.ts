/* Lo que puede romperse de verdad en la fachada: el filtrado por
 * `scanId` y la baja de los siete oyentes.
 *
 * Tauri se sustituye por un doble. No es por comodidad: `listen` y
 * `invoke` solo existen dentro del WebView, así que sin doble no hay
 * forma de probar esta capa fuera de la aplicación. Lo que se prueba es
 * nuestra lógica —filtrar, desuscribir, normalizar el error—, nunca la
 * de Tauri.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
const listen = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: (...args: unknown[]) => listen(...args) }));

const { cancelScan, scanFolder, subscribeToScan } = await import("./scan");
const SCAN_EVENTS = {
  started: "scan:started", batch: "scan:batch", progress: "scan:progress",
  finished: "scan:finished", camera: "scan:camera", details: "scan:details", error: "scan:error",
};

/** Guarda el handler de cada evento para poder dispararlos a mano. */
type Emit = (event: string, payload: unknown) => void;

function wireListen(): { emit: Emit; unlistens: ReturnType<typeof vi.fn>[] } {
  const handlers = new Map<string, (e: { payload: unknown }) => void>();
  const unlistens: ReturnType<typeof vi.fn>[] = [];

  listen.mockImplementation((name: string, handler: (e: { payload: unknown }) => void) => {
    handlers.set(name, handler);
    const off = vi.fn();
    unlistens.push(off);
    return Promise.resolve(off);
  });

  return {
    emit: (event, payload) => handlers.get(event)?.({ payload }),
    unlistens,
  };
}

beforeEach(() => {
  invoke.mockReset();
  listen.mockReset();
});

describe("scanFolder", () => {
  it("pasa la ruta y devuelve el scanId", async () => {
    invoke.mockResolvedValue("scan-0");

    await expect(scanFolder("E:\\DCIM")).resolves.toBe("scan-0");
    expect(invoke).toHaveBeenCalledWith("scan_folder", { path: "E:\\DCIM" });
  });

  it("rechaza con un CvError normalizado", async () => {
    invoke.mockRejectedValue({
      code: "not-found",
      message: "CyberView couldn't find this file or folder.",
    });

    await expect(scanFolder("E:\\NADA")).rejects.toEqual({
      code: "not-found",
      message: "CyberView couldn't find this file or folder.",
    });
  });

  /* Un panic no llega a la pantalla ni pasando por aquí. */
  it("convierte un rechazo crudo en la frase genérica", async () => {
    invoke.mockRejectedValue("thread 'main' panicked at src/lib.rs:42");

    await expect(scanFolder("E:\\DCIM")).rejects.toEqual({
      code: "unexpected",
      message: "Something went wrong inside CyberView. Try again.",
    });
  });
});

describe("cancelScan", () => {
  it("manda el scanId en camelCase, como espera Tauri", async () => {
    invoke.mockResolvedValue(true);

    await expect(cancelScan("scan-3")).resolves.toBe(true);
    expect(invoke).toHaveBeenCalledWith("cancel_scan", { scanId: "scan-3" });
  });

  it("false no es un fallo: el escaneo ya no estaba vivo", async () => {
    invoke.mockResolvedValue(false);
    await expect(cancelScan("scan-404")).resolves.toBe(false);
  });
});

describe("subscribeToScan", () => {
  it("escucha los siete eventos del contrato", async () => {
    const { unlistens } = wireListen();
    await subscribeToScan({});

    expect(listen).toHaveBeenCalledTimes(7);
    expect(listen.mock.calls.map((c) => c[0]).sort()).toEqual(
      Object.values(SCAN_EVENTS).slice().sort(),
    );
    expect(unlistens).toHaveLength(7);
  });

  it("entrega lo que es de este escaneo", async () => {
    const { emit } = wireListen();
    const onBatch = vi.fn();
    const onFinished = vi.fn();

    const sub = await subscribeToScan({ onBatch, onFinished });
    sub.attach("scan-0");

    emit(SCAN_EVENTS.batch, { scanId: "scan-0", items: [] });
    emit(SCAN_EVENTS.finished, { scanId: "scan-0", totals: {}, cameraModel: null });

    expect(onBatch).toHaveBeenCalledOnce();
    expect(onFinished).toHaveBeenCalledOnce();
  });

  /* La razón de que esta función exista. Cambiar de carpeta a media
   * carga deja dos escaneos vivos, y sin filtro los archivos del
   * segundo aparecerían en la cuadrícula del primero. */
  it("descarta lo que es de otro escaneo", async () => {
    const { emit } = wireListen();
    const onBatch = vi.fn();
    const onError = vi.fn();

    const sub = await subscribeToScan({ onBatch, onError });
    sub.attach("scan-0");

    emit(SCAN_EVENTS.batch, { scanId: "scan-1", items: [{ id: "x" }] });
    emit(SCAN_EVENTS.error, { scanId: "scan-1", path: null, code: "access-denied" });

    expect(onBatch).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it("no revienta si no se pasa handler para un evento", async () => {
    const { emit } = wireListen();
    const sub = await subscribeToScan({});
    sub.attach("scan-0");

    expect(() => emit(SCAN_EVENTS.progress, { scanId: "scan-0", dirs: 1, files: 2, bytes: 3 }))
      .not.toThrow();
  });

  /* Olvidarse de uno es la fuga clásica de esta clase de API. */
  it("un solo unlisten cierra los siete", async () => {
    const { unlistens } = wireListen();
    const sub = await subscribeToScan({});

    sub.unlisten();

    expect(unlistens).toHaveLength(7);
    for (const off of unlistens) expect(off).toHaveBeenCalledOnce();
  });

  /* La carrera que casi se cuela. `scan_folder` lanza el recorrido y
   * LUEGO devuelve el id, así que con una carpeta de tres archivos el
   * escaneo entero ocurre antes de que el frontend sepa a qué id
   * atenerse. Si esos eventos se perdieran, la pantalla se quedaría en
   * SCANNING para siempre. */
  it("entrega lo que llegó antes de saber el scanId", async () => {
    const { emit } = wireListen();
    const onBatch = vi.fn();
    const onFinished = vi.fn();

    const sub = await subscribeToScan({ onBatch, onFinished });

    // El escaneo entero ocurre antes del attach.
    emit(SCAN_EVENTS.batch, { scanId: "scan-0", items: [{ id: "a" }] });
    emit(SCAN_EVENTS.finished, { scanId: "scan-0", totals: {}, cameraModel: null });

    expect(onBatch).not.toHaveBeenCalled();

    sub.attach("scan-0");

    expect(onBatch).toHaveBeenCalledOnce();
    expect(onFinished).toHaveBeenCalledOnce();
  });

  it("respeta el orden al entregar lo guardado", async () => {
    const { emit } = wireListen();
    const seen: number[] = [];

    const sub = await subscribeToScan({
      onProgress: ({ files }) => seen.push(files),
    });

    for (const files of [1, 2, 3]) {
      emit(SCAN_EVENTS.progress, { scanId: "scan-0", dirs: 0, files, bytes: 0 });
    }
    sub.attach("scan-0");

    expect(seen).toEqual([1, 2, 3]);
  });

  /* Lo guardado de otro escaneo se tira al adjuntar, así que el buffer
   * no puede crecer con correo ajeno. */
  it("descarta lo guardado de otro escaneo al adjuntar", async () => {
    const { emit } = wireListen();
    const onBatch = vi.fn();

    const sub = await subscribeToScan({ onBatch });

    emit(SCAN_EVENTS.batch, { scanId: "scan-9", items: [] });
    sub.attach("scan-0");

    expect(onBatch).not.toHaveBeenCalled();
  });
});
