/* @vitest-environment jsdom */
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const readMetadata = vi.hoisted(() => vi.fn());
vi.mock("../../services/metadata", () => ({ readMetadata }));
import { compose, useMetadata } from "./useMetadata";
import type { MediaItem } from "../../types/media";
import type { ExifData } from "../../types/metadata";

/* La frontera con Rust, que es donde se rompió el programa entero.
 *
 * `Option::None` cruza serde como `null`, y esto preguntaba por
 * `undefined`. El `null` pasaba el filtro, `formatAperture` hacía
 * `null.toFixed(1)` y React desmontaba el árbol: con una ventana sin marco
 * de sistema, eso se ve como una mancha negra sin un solo mensaje.
 *
 * Por eso la prueba no es "formatea bien la apertura" —eso ya se ve— sino
 * **que un payload entero de nulls no tumbe nada y no se cuele un "null"
 * escrito en la ficha**. Un vídeo trae exactamente eso: todos los campos
 * vacíos.
 */

const ITEM: MediaItem = {
  id: "abc123",
  path: "E:\\DCIM\\100MSDCF\\MOV001.MPG",
  fileName: "MOV001.MPG",
  size: 4_194_304,
  modified: null,
  kind: "video", rating: 0, turns: 0, imported: false,
};

/** Lo que devuelve Rust para un archivo sin EXIF: todo a null. */
const VACIO: ExifData = {
  make: null,
  model: null,
  width: null,
  height: null,
  iso: null,
  exposureTime: null,
  fNumber: null,
  focalLength: null,
  takenAt: null,
  dateIsFallback: false,
};

describe("compose", () => {
  it("un ExifData entero a null no tumba nada", () => {
    expect(() => compose(ITEM, VACIO)).not.toThrow();
  });

  it("y no deja una fila con la palabra null dentro", () => {
    const meta = compose(ITEM, VACIO);

    /* `String(null)` da "null", que es la otra mitad del mismo fallo: no
     * lanza, solo escribe una mentira en la ficha. */
    expect(meta.iso).toBeUndefined();
    expect(meta.aperture).toBeUndefined();
    expect(meta.focal).toBeUndefined();
    expect(meta.resolution).toBeUndefined();
    expect(meta.date).toBeUndefined();

    /* El tamaño sí, que ese lo sabe el escaneo y no el EXIF: la ficha de
     * un vídeo no se queda en blanco. */
    expect(meta.fileSize).toBe("4.0 MB");
  });

  it("con datos de verdad, los formatea", () => {
    const meta = compose(ITEM, {
      ...VACIO,
      make: "SONY",
      model: "DSC-P100",
      iso: 100,
      fNumber: 2.8,
      focalLength: 7.9,
      width: 2592,
      height: 1944,
    });

    expect(meta.make).toBe("SONY");
    expect(meta.iso).toBe("100");
    expect(meta.aperture).toBe("F2.8");
    expect(meta.focal).toBe("8 mm");
    expect(meta.resolution).toBe("2592 × 1944");
    expect(meta.megapixels).toBe("5.0 MP");
  });

  it("una resolución a medias no enseña media resolución", () => {
    const meta = compose(ITEM, { ...VACIO, width: 2592 });

    expect(meta.resolution).toBeUndefined();
    expect(meta.megapixels).toBeUndefined();
  });
});

describe("lo ya leído", () => {
  beforeEach(() => readMetadata.mockReset().mockImplementation(async () => ({ ...VACIO, model: `M${readMetadata.mock.calls.length}` })));
  afterEach(cleanup);
  const model = async (item: MediaItem) => {
    const { result, unmount } = renderHook(() => useMetadata(item));
    await waitFor(() => expect(result.current.meta.model).toBeDefined());
    unmount();
    return result.current.meta.model;
  };

  /* La memoria moría con el panel: cada vuelta al visor releía la tarjeta. */
  it("se recuerda al cerrar y volver a abrir la ficha", async () => {
    const photo = { ...ITEM, path: "E:/1.JPG" };
    expect(await model(photo)).toBe("M1");
    expect(await model({ ...photo })).toBe("M1");
    expect(readMetadata).toHaveBeenCalledTimes(1);
  });

  /* Dos tarjetas distintas en la misma ranura repiten las rutas. */
  it("no se confunde con otro archivo que tiene la misma ruta", async () => {
    const photo = { ...ITEM, path: "E:/2.JPG", modified: 1 };
    await model(photo);
    expect(await model({ ...photo, modified: 2 })).toBe("M2");
  });
});
