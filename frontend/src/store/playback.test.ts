import { beforeEach, describe, expect, it } from "vitest";

import { usePlayback } from "./playback";

/* Las reglas del volumen, que son las que tienen memoria y por tanto las
 * que se pueden romper sin que se note en pantalla: que sobreviva al
 * cambio de vídeo, que moverlo quite el silencio y que quitar el silencio
 * con el mando en cero devuelva algo audible.
 *
 * El `<video>` se finge con un objeto de dos campos. No hace falta más:
 * el store solo le escribe `volume` y `muted`, y lo que importa es
 * comprobar que se los escribe — un mando que cambia el número de la
 * pantalla y no toca el elemento es exactamente el fallo a cazar.
 */

function fakeVideo() {
  return { volume: 1, muted: false, paused: true } as unknown as HTMLVideoElement;
}

describe("volumen", () => {
  beforeEach(() => {
    usePlayback.getState().attach(null);
    usePlayback.getState().setVolume(1);
  });

  it("se vuelca al elemento al engancharlo", () => {
    usePlayback.getState().setVolume(0.4);
    const video = fakeVideo();
    usePlayback.getState().attach(video);

    expect(video.volume).toBeCloseTo(0.4);
    expect(video.muted).toBe(false);
  });

  it("sobrevive al cambio de vídeo", () => {
    usePlayback.getState().setVolume(0.3);
    /* Soltar y volver a enganchar es lo que pasa al pasar de vídeo. */
    usePlayback.getState().attach(null);
    usePlayback.getState().attach(fakeVideo());

    expect(usePlayback.getState().volume).toBeCloseTo(0.3);
    /* Y lo que sí es de cada vídeo vuelve a cero. */
    expect(usePlayback.getState().position).toBe(0);
    expect(usePlayback.getState().duration).toBe(0);
  });

  it("se recorta a 0–1", () => {
    usePlayback.getState().setVolume(2);
    expect(usePlayback.getState().volume).toBe(1);
    usePlayback.getState().setVolume(-1);
    expect(usePlayback.getState().volume).toBe(0);
  });

  it("moverlo quita el silencio", () => {
    const video = fakeVideo();
    usePlayback.getState().attach(video);
    usePlayback.getState().toggleMute();
    expect(usePlayback.getState().muted).toBe(true);

    usePlayback.getState().setVolume(0.6);
    expect(usePlayback.getState().muted).toBe(false);
    expect(video.muted).toBe(false);
  });

  it("arrastrarlo al cero no enciende el silencio ni lo apaga", () => {
    usePlayback.getState().setVolume(0);
    expect(usePlayback.getState().muted).toBe(false);
  });

  it("quitar el silencio con el mando en cero devuelve algo audible", () => {
    usePlayback.getState().setVolume(0);
    usePlayback.getState().toggleMute();
    usePlayback.getState().toggleMute();

    expect(usePlayback.getState().muted).toBe(false);
    expect(usePlayback.getState().volume).toBeGreaterThan(0);
  });
});
