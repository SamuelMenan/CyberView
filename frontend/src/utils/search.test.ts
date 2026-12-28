import { describe, expect, it, vi } from "vitest";

import { searchItems } from "./search";
import type { MediaItem } from "../types/media";

const item = (fileName: string, path: string, modified: number | null = null): MediaItem => ({
  id: fileName,
  path,
  fileName,
  size: 1,
  modified,
  kind: "image", rating: 0, turns: 0, imported: false,
});

/* `String.raw` y no comillas dobles: una ruta de Windows va llena de `\`,
 * y `"E:\DCIM\100MSDCF"` no es la ruta — es `\D`, `\1` y `\M`, tres
 * escapes, dos de ellos octales. TypeScript los rechaza en modo estricto
 * (TS1487) y, por ser un error de sintaxis, tsc ni llega al pase
 * semántico: un fallo aquí esconde todos los demás del proyecto. */
const ITEMS = [
  item("DSC01234.JPG", String.raw`E:\DCIM\100MSDCF\DSC01234.JPG`),
  item("MAH00001.MP4", String.raw`E:\MP_ROOT\100ANV01\MAH00001.MP4`),
  item("IMG_0007.HEIC", String.raw`E:\DCIM\200MSDCF\IMG_0007.HEIC`),
];

describe("searchItems", () => {
  /* Formatear la fecha de todos en cada tecla costaba 2 s con 50.000. */
  it("prepara cada archivo una sola vez, no en cada tecla", () => {
    const format = vi.spyOn(Intl.DateTimeFormat.prototype as { readonly format: unknown }, "format", "get");
    const items = [item("A.JPG", "E:/A.JPG", 1e12), item("B.JPG", "E:/B.JPG", 1e12)];
    for (const typed of ["z", "zz", "zzz"]) searchItems(items, typed);
    expect(format).toHaveBeenCalledTimes(items.length);
    format.mockRestore();
  });

  /* La misma referencia, no una copia: una copia nueva por pulsación
   * invalidaría la memoización de la cuadrícula y la repintaría entera
   * mientras se teclea. */
  it("sin consulta devuelve la MISMA lista", () => {
    expect(searchItems(ITEMS, "")).toBe(ITEMS);
    expect(searchItems(ITEMS, "   ")).toBe(ITEMS);
  });

  it("busca por nombre", () => {
    expect(searchItems(ITEMS, "DSC")).toHaveLength(1);
    expect(searchItems(ITEMS, "mah")).toHaveLength(1);
  });

  /* Las cámaras escriben en mayúsculas y nadie teclea así. */
  it("ignora la caja", () => {
    expect(searchItems(ITEMS, "dsc01234.jpg")).toHaveLength(1);
  });

  /* Buscar la carpeta es como se separa una tarjeta con dos sesiones. */
  it("busca también por carpeta", () => {
    expect(searchItems(ITEMS, "200MSDCF")).toHaveLength(1);
    expect(searchItems(ITEMS, "MP_ROOT")).toHaveLength(1);
  });

  it("sin coincidencias devuelve vacío, no todo", () => {
    expect(searchItems(ITEMS, "zzz")).toHaveLength(0);
  });

  /* ── Los otros dos criterios de SPEC §22 ─────────────────────────── */

  describe("por fecha", () => {
    /* Fecha local, no UTC: una foto de las once de la noche no debe
     * aparecer bajo el día siguiente. Se construye con `new Date(y, m, d)`
     * justamente para que el test diga lo mismo en cualquier zona. */
    const taken = new Date(2012, 8, 14, 23, 30).getTime();
    const DATED = [item("DSC01234.JPG", String.raw`E:\DCIM\DSC01234.JPG`, taken)];

    it("encuentra por año", () => {
      expect(searchItems(DATED, "2012")).toHaveLength(1);
    });

    it("encuentra por año y mes", () => {
      expect(searchItems(DATED, "2012-09")).toHaveLength(1);
    });

    it("no encuentra por otro año", () => {
      expect(searchItems(DATED, "2011")).toHaveLength(0);
    });

    /* Un archivo sin fecha no es un archivo de cualquier año. */
    it("un archivo sin fecha no casa con ninguna", () => {
      const undated = [item("SIN.JPG", String.raw`E:\SIN.JPG`)];
      expect(searchItems(undated, "2012")).toHaveLength(0);
    });
  });

  describe("por modelo de cámara", () => {
    /* El modelo es de la biblioteca, no de cada archivo: se deduce de una
     * muestra al terminar el escaneo. Si casa, casan todos. */
    it("devuelve todo cuando la consulta casa con la cámara", () => {
      expect(searchItems(ITEMS, "DSC-H70", "SONY DSC-H70")).toHaveLength(ITEMS.length);
    });

    it("no casa a medias con otro modelo", () => {
      expect(searchItems(ITEMS, "EOS", "SONY DSC-H70")).toHaveLength(0);
    });

    /* Sin modelo deducido, la búsqueda es la de siempre. */
    it("sin cámara conocida se comporta igual que antes", () => {
      expect(searchItems(ITEMS, "DSC01234", null)).toHaveLength(1);
    });
  });

  describe("con los datos de cada archivo leídos", () => {
    const items = [item("A.JPG", "E:/A.JPG", 1e12), item("B.JPG", "E:/B.JPG", 1e12), item("C.AVI", "E:/C.AVI", 1e12)];
    const about = (id: string, camera: string | null, takenAt: string | null) =>
      ({ id, camera, takenAt, width: null, height: null, duration: null });
    const details = new Map([
      [items[0].id, about(items[0].id, "SONY DSC-H70", "2012-09-14T10:00:00")],
      [items[1].id, about(items[1].id, "SONY DSC-W5", null)],
      [items[2].id, about(items[2].id, null, null)],
    ]);
    const found = (query: string) => searchItems(items, query, "SONY DSC-H70", details).map(({ fileName }) => fileName);

    it("cada uno por su cámara; el que no la dice, por la de la tarjeta", () => {
      expect(found("W5")).toEqual(["B.JPG"]);
      expect(found("H70")).toEqual(["A.JPG", "C.AVI"]);
    });

    it("por la fecha de captura y no la del archivo", () => {
      expect(found("2012-09-14")).toEqual(["A.JPG"]);
      expect(found("2001-09")).toEqual(["B.JPG", "C.AVI"]);
    });
  });
});
