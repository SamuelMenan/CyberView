/* @vitest-environment jsdom */

/* Adelantar la conversión al momento de seleccionar, sin convertir media
 * tarjeta por el camino.
 *
 * Es la parte del arreglo del vídeo que puede salir cara si se hace mal:
 * seleccionar es un gesto barato —veinte celdas en dos segundos con las
 * flechas— y una conversión por celda es el ventilador a tope para
 * archivos que nadie va a mirar. Las tres cosas que lo impiden son las
 * tres que se prueban aquí: la espera antes de arrancar, que pasar de
 * largo no arranque nada, y que cambiar de selección cancele lo anterior.
 *
 * Tauri se sustituye por un doble, como en `store/playable.test.ts`: la
 * fachada solo existe dentro del WebView.
 *
 * jsdom no decodifica vídeo, así que aquí se decide cuándo contesta el
 * archivo (`answersIn`). Nunca trae imagen: es el camino que interesa.
 */

import { act, renderHook } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const preparePlayable = vi.fn();
const cancelPlayable = vi.fn();
const subscribeToPlayable = vi.fn();

vi.mock("../../services/playable", () => ({
  preparePlayable: (...args: unknown[]) => preparePlayable(...args),
  cancelPlayable: (...args: unknown[]) => cancelPlayable(...args),
  subscribeToPlayable: (...args: unknown[]) => subscribeToPlayable(...args),
}));

const { useVideoPicture, usePicturePrefetch } = await import("./usePicture");
const { useLibrary } = await import("../../store/library");
const { usePlayable } = await import("../../store/playable");
const { useSelection } = await import("../../store/selection");

import type { MediaItem } from "../../types/media";

function item(id: string, kind: MediaItem["kind"], fileName: string): MediaItem {
  return { id, path: `E:\\DCIM\\${fileName}`, fileName, size: 1024, modified: null, kind, rating: 0, turns: 0, imported: false };
}

const FOTO = item("a", "image", "DSC00001.JPG");
const UNO = item("b", "video", "MOV00002.MP4");
const DOS = item("c", "video", "MOV00003.MP4");

/** La pausa tras seleccionar más lo que tarda en contestar, con margen. */
const TODO_EL_TIEMPO = 6000;

/** Cuánto tarda el archivo en decir que no tiene imagen. */
let answersIn = 100;

beforeEach(() => {
  vi.useFakeTimers();
  answersIn = 100;
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "src", "set").mockImplementation(function (this: HTMLMediaElement) {
    if (answersIn < Infinity) setTimeout(() => this.dispatchEvent(new Event("loadedmetadata")), answersIn);
  });
  preparePlayable.mockReset();
  cancelPlayable.mockReset();
  subscribeToPlayable.mockReset();
  preparePlayable.mockResolvedValue({ jobId: "playable-1", path: null });
  subscribeToPlayable.mockResolvedValue({ attach: () => {}, unlisten: () => {} });

  usePlayable.getState().reset();
  useLibrary.getState().reset();
  useLibrary.getState().addBatch([FOTO, UNO, DOS]);
  useSelection.getState().select(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("la imagen del vídeo abierto", () => {
  const open = () => renderHook(() => useVideoPicture(UNO.path, "video")).result;
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  /* M16: a los 4 s se daba por roto y se convertía entero, que en una
   * tarjeta lenta tarda mucho más que esperar. */
  it("un archivo lento se dice lento, y su respuesta vale cuando llega", async () => {
    answersIn = 9000;
    const picture = open();
    expect(picture.current).toBe("probing");
    await wait(5000);
    expect(picture.current).toBe("slow");
    await wait(5000);
    expect(picture.current).toBe("none");
  });

  it("uno que no contesta nunca no deja al visor esperando para siempre", async () => {
    answersIn = Infinity;
    const picture = open();
    await wait(60_000);
    expect(picture.current).toBe("none");
  });
});

describe("adelantar la conversión de lo seleccionado", () => {
  it("no arranca nada mientras se pasa de largo", async () => {
    renderHook(() => usePicturePrefetch());

    /* El gesto de recorrer la tarjeta con las flechas: cada celda dura
     * menos que el retardo. */
    useSelection.getState().select(UNO.id);
    await vi.advanceTimersByTimeAsync(300);
    useSelection.getState().select(DOS.id);
    await vi.advanceTimersByTimeAsync(300);
    useSelection.getState().select(FOTO.id);
    await vi.advanceTimersByTimeAsync(TODO_EL_TIEMPO);

    expect(preparePlayable).not.toHaveBeenCalled();
  });

  it("una foto no se convierte", async () => {
    renderHook(() => usePicturePrefetch());

    useSelection.getState().select(FOTO.id);
    await vi.advanceTimersByTimeAsync(TODO_EL_TIEMPO);

    expect(preparePlayable).not.toHaveBeenCalled();
  });

  it("pararse en un vídeo prepara su copia", async () => {
    renderHook(() => usePicturePrefetch());

    useSelection.getState().select(UNO.id);
    await vi.advanceTimersByTimeAsync(TODO_EL_TIEMPO);

    expect(preparePlayable).toHaveBeenCalledWith(UNO.path);
    expect(usePlayable.getState().path).toBe(UNO.path);
  });

  it("no convierte por adelantado uno que solo es lento", async () => {
    answersIn = Infinity;
    renderHook(() => usePicturePrefetch());
    useSelection.getState().select(UNO.id);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(preparePlayable).not.toHaveBeenCalled();
  });

  /* Lo que evita que recorrer la tarjeta deje diez conversiones vivas. */
  it("cambiar de selección cancela la anterior", async () => {
    renderHook(() => usePicturePrefetch());

    useSelection.getState().select(UNO.id);
    await vi.advanceTimersByTimeAsync(TODO_EL_TIEMPO);
    expect(usePlayable.getState().path).toBe(UNO.path);

    useSelection.getState().select(DOS.id);
    await vi.advanceTimersByTimeAsync(0);

    /* Se suelta en cuanto cambia la selección, sin esperar a que la
     * siguiente arranque: el trabajo viejo ya no le importa a nadie. */
    expect(cancelPlayable).toHaveBeenCalledWith("playable-1");
    expect(usePlayable.getState().path).toBeNull();
  });

  /* Y lo que NO debe pasar: cancelar una conversión que pidió el visor.
   * Es suya, y el visor la suelta al cerrarse; soltarla desde aquí
   * dejaría el vídeo abierto esperando una copia que ya nadie hace. */
  it("no cancela la conversión que pidió otro", async () => {
    renderHook(() => usePicturePrefetch());

    /* El visor la pide directamente, sin pasar por la selección. */
    usePlayable.getState().ensure(UNO.path);
    await vi.advanceTimersByTimeAsync(0);

    useSelection.getState().select(UNO.id);
    await vi.advanceTimersByTimeAsync(TODO_EL_TIEMPO);
    useSelection.getState().select(DOS.id);
    await vi.advanceTimersByTimeAsync(0);

    expect(cancelPlayable).not.toHaveBeenCalled();
    expect(usePlayable.getState().path).toBe(UNO.path);
  });
});
