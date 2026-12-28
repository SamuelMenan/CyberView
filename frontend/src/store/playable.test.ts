/* Lo que puede romperse de verdad aquí: que una respuesta que llega
 * tarde pise la pantalla del vídeo siguiente.
 *
 * Pasar de un vídeo a otro antes de que termine la conversión es un gesto
 * de un segundo, y la conversión tarda varios: es el caso normal, no el
 * raro. Si el `ready` del primero llegara y se aplicara, el visor se
 * pondría a reproducir la copia de un archivo que ya no está abierto.
 *
 * Tauri se sustituye por un doble, como en `services/scan.test.ts`: la
 * fachada solo existe dentro del WebView.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const preparePlayable = vi.fn();
const cancelPlayable = vi.fn();
const subscribeToPlayable = vi.fn();

vi.mock("../services/playable", () => ({
  preparePlayable: (...args: unknown[]) => preparePlayable(...args),
  cancelPlayable: (...args: unknown[]) => cancelPlayable(...args),
  subscribeToPlayable: (...args: unknown[]) => subscribeToPlayable(...args),
}));

const { usePlayable } = await import("./playable");

const UNO = "E:\\DCIM\\MOV001.MP4";
const DOS = "E:\\DCIM\\MOV002.MP4";

/** Deja el doble listo y devuelve los manejadores y el `attach` recibidos. */
function wire(): {
  handlers: () => Record<string, (arg: never) => void>;
  attached: () => string | null;
  unlistened: () => number;
} {
  let captured: Record<string, (arg: never) => void> = {};
  let attached: string | null = null;
  let unlistened = 0;

  /* El doble recibe SOLO los manejadores: el id llega después, con
   * `attach`. Ese es justamente el orden que arregla el vídeo colgado en
   * PREPARING 0 %. */
  subscribeToPlayable.mockImplementation((handlers: Record<string, never>) => {
    captured = handlers as unknown as Record<string, (arg: never) => void>;
    return Promise.resolve({
      attach: (id: string) => {
        attached = id;
      },
      unlisten: () => {
        unlistened += 1;
      },
    });
  });

  return {
    handlers: () => captured,
    attached: () => attached,
    unlistened: () => unlistened,
  };
}

/** Deja correr las promesas pendientes del store. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("la copia reproducible", () => {
  beforeEach(() => {
    usePlayable.getState().reset();
    preparePlayable.mockReset();
    cancelPlayable.mockReset();
    subscribeToPlayable.mockReset();
  });

  /* Si ya estaba hecha no hay trabajo al que atarse. Se escucha igual
   * —no se puede saber que está en caché sin preguntar— pero no se
   * adjunta a ningún id, así que no llega nada. */
  it("si ya está en caché, se marca lista sin atarse a ningún trabajo", async () => {
    preparePlayable.mockResolvedValue({ jobId: "playable-1", path: "C:\\cache\\a.mp4" });
    const { attached } = wire();

    usePlayable.getState().ensure(UNO);
    await settle();

    expect(usePlayable.getState().status).toBe("ready");
    expect(usePlayable.getState().copy).toBe("C:\\cache\\a.mp4");
    expect(attached()).toBeNull();
  });

  /* EL fallo: los vídeos se quedaban en PREPARING PICTURE 0 %.
   *
   * `prepare_playable` arranca la conversión y DESPUÉS devuelve el id, así
   * que suscribirse con el id en la mano llega tarde: los tres `listen()`
   * son tres idas y vueltas por IPC, y con la galería generando
   * miniaturas pueden tardar más que la conversión entera. El
   * `playable:ready` se emitía al vacío y el visor no salía de ahí. */
  it("escucha antes de pedir", async () => {
    const order: string[] = [];
    preparePlayable.mockImplementation(() => {
      order.push("pedir");
      return Promise.resolve({ jobId: "playable-1", path: null });
    });
    subscribeToPlayable.mockImplementation(() => {
      order.push("escuchar");
      return Promise.resolve({ attach: () => {}, unlisten: () => {} });
    });

    usePlayable.getState().ensure(UNO);
    await settle();

    expect(order).toEqual(["escuchar", "pedir"]);
  });

  /* Y se ata al trabajo en cuanto se sabe cuál es, para que lo que llegó
   * mientras tanto se entregue en vez de perderse. */
  it("se ata al trabajo y entrega lo que llegó antes", async () => {
    const { handlers, attached } = wire();
    preparePlayable.mockResolvedValue({ jobId: "playable-1", path: null });

    usePlayable.getState().ensure(UNO);
    await settle();

    expect(attached()).toBe("playable-1");

    handlers().onReady?.("C:/cache/a.mp4" as never);
    expect(usePlayable.getState().status).toBe("ready");
  });

  it("pedirla dos veces para el mismo archivo no arranca dos trabajos", async () => {
    preparePlayable.mockResolvedValue({ jobId: "playable-1", path: null });
    wire();

    usePlayable.getState().ensure(UNO);
    usePlayable.getState().ensure(UNO);
    await settle();

    expect(preparePlayable).toHaveBeenCalledTimes(1);
  });

  it("un aviso que llega tarde no pisa al vídeo siguiente", async () => {
    preparePlayable.mockResolvedValue({ jobId: "playable-1", path: null });
    const { handlers } = wire();

    usePlayable.getState().ensure(UNO);
    await settle();
    const delPrimero = handlers();

    /* El usuario pasa al siguiente vídeo. */
    preparePlayable.mockResolvedValue({ jobId: "playable-2", path: null });
    usePlayable.getState().ensure(DOS);
    await settle();

    /* Y AHORA termina la conversión del primero. */
    delPrimero.onReady("C:\\cache\\vieja.mp4" as never);
    delPrimero.onProgress(0.9 as never);

    expect(usePlayable.getState().path).toBe(DOS);
    expect(usePlayable.getState().status).toBe("preparing");
    expect(usePlayable.getState().copy).toBeNull();
  });

  it("cambiar de vídeo cancela el trabajo anterior", async () => {
    preparePlayable.mockResolvedValue({ jobId: "playable-1", path: null });
    wire();

    usePlayable.getState().ensure(UNO);
    await settle();
    usePlayable.getState().ensure(DOS);

    expect(cancelPlayable).toHaveBeenCalledWith("playable-1");
  });

  it("si el comando falla, se queda en fallido y no en preparando", async () => {
    wire();
    preparePlayable.mockRejectedValue(new Error("no hay Tauri"));

    usePlayable.getState().ensure(UNO);
    await settle();

    expect(usePlayable.getState().status).toBe("failed");
  });
});
