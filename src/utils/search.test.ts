import { describe, expect, it } from "vitest";

import { searchItems } from "./search";
import type { MediaItem } from "../types/media";

const item = (fileName: string, path: string): MediaItem => ({
  id: fileName,
  path,
  fileName,
  size: 1,
  modified: null,
  kind: "image",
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
});
