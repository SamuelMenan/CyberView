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
 * # Por qué el sondeo contesta que NO hay imagen
 *
 * Porque jsdom no trae decodificador: un `<video>` ahí no carga nada y no
 * emite `loadedmetadata` nunca. O sea que el sondeo agota su plazo, que
 * es exactamente el camino que lleva a pedir la copia — el que interesa.
 * Y de paso prueba que un archivo que no contesta no deja el programa
 * esperando para siempre.
 *
 * Por lo mismo, al correr esto jsdom escribe «Not implemented:
 * HTMLMediaElement's pause()/load()» por cada sondeo. No es un fallo: son
 * las dos llamadas con las que el sondeo suelta su elemento, y jsdom no
 * las tiene. En el WebView sí están, y son las que evitan que quede una
 * descarga viva compitiendo con la conversión.
 */

import { renderHook } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const preparePlayable = vi.fn();
const cancelPlayable = vi.fn();
const subscribeToPlayable = vi.fn();

vi.mock("../../services/playable", () => ({
  preparePlayable: (...args: unknown[]) => preparePlayable(...args),
  cancelPlayable: (...args: unknown[]) => cancelPlayable(...args),
  subscribeToPlayable: (...args: unknown[]) => subscribeToPlayable(...args),
}));

const { probePicture, usePicturePrefetch } = await import("./usePicture");
const { useLibrary } = await import("../../store/library");
const { usePlayable } = await import("../../store/playable");
const { useSelection } = await import("../../store/selection");

import type { MediaItem } from "../../types/media";

function item(id: string, kind: MediaItem["kind"], fileName: string): MediaItem {
  return { id, path: `E:\\DCIM\\${fileName}`, fileName, size: 1024, modified: null, kind };
}

const FOTO = item("a", "image", "DSC00001.JPG");
const UNO = item("b", "video", "MOV00002.MP4");
const DOS = item("c", "video", "MOV00003.MP4");

/** El plazo del sondeo más el retardo de la selección, con margen. */
const TODO_EL_TIEMPO = 6000;

beforeEach(() => {
  vi.useFakeTimers();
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
  vi.useRealTimers();
});

describe("el sondeo", () => {
  /* Un archivo que ni falla ni contesta no puede dejar al visor
   * esperando: al vencer el plazo se responde que no hay imagen, que es
   * lo que manda intentar la conversión. */
  it("responde que no hay imagen si el archivo no contesta", async () => {
    const answer = probePicture("cvmedia://localhost/nada.mp4");
    await vi.advanceTimersByTimeAsync(TODO_EL_TIEMPO);

    expect(await answer).toBe(false);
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
