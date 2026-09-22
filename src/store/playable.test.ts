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

/** Deja el doble listo y devuelve los manejadores que recibió. */
function wire(): { handlers: () => Record<string, (arg: never) => void> } {
  let captured: Record<string, (arg: never) => void> = {};
  subscribeToPlayable.mockImplementation((_id: string, handlers: Record<string, never>) => {
    captured = handlers as unknown as Record<string, (arg: never) => void>;
    return Promise.resolve(() => {});
  });
  return { handlers: () => captured };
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

  it("si ya está en caché, no hay trabajo ni suscripción", async () => {
    preparePlayable.mockResolvedValue({ jobId: "playable-1", path: "C:\\cache\\a.mp4" });

    usePlayable.getState().ensure(UNO);
    await settle();

    expect(usePlayable.getState().status).toBe("ready");
    expect(usePlayable.getState().copy).toBe("C:\\cache\\a.mp4");
    expect(subscribeToPlayable).not.toHaveBeenCalled();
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
    preparePlayable.mockRejectedValue(new Error("no hay Tauri"));

    usePlayable.getState().ensure(UNO);
    await settle();

    expect(usePlayable.getState().status).toBe("failed");
  });
});
