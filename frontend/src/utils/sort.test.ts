/* El orden de la biblioteca. `SPEC.md` §40 lo lista entre la lógica
 * crítica que hay que probar, y hasta ahora no había ni orden ni prueba.
 */

import { describe, expect, it } from "vitest";

import { byCaptureDate } from "./sort";
import type { MediaItem } from "../types/media";

function item(fileName: string, modified: number | null): MediaItem {
  return {
    id: fileName,
    path: `E:\\DCIM\\100MSDCF\\${fileName}`,
    fileName,
    size: 1024,
    modified,
    kind: "image", rating: 0, turns: 0, imported: false,
  };
}

function names(items: MediaItem[]): string[] {
  return items.map((i) => i.fileName);
}

describe("byCaptureDate", () => {
  /* Lo que la sesión de `PLAN.md` §1 necesita: lo que se acaba de
   * disparar, arriba. */
  it("puts the most recent first", () => {
    const sorted = byCaptureDate([
      item("OLD.JPG", 1_000),
      item("NEW.JPG", 3_000),
      item("MID.JPG", 2_000),
    ]);

    expect(names(sorted)).toEqual(["NEW.JPG", "MID.JPG", "OLD.JPG"]);
  });

  /* Una ráfaga cae dentro del mismo segundo, y FAT32 guarda la hora con
   * 2 segundos de resolución: sin desempate, el orden de una ráfaga
   * dependería del motor de `sort` y podría cambiar entre escaneos. */
  it("breaks ties by name, ascending, so a burst keeps its order", () => {
    const sorted = byCaptureDate([
      item("DSC00003.JPG", 5_000),
      item("DSC00001.JPG", 5_000),
      item("DSC00002.JPG", 5_000),
    ]);

    expect(names(sorted)).toEqual(["DSC00001.JPG", "DSC00002.JPG", "DSC00003.JPG"]);
  });

  /* Sin fecha no es "el más antiguo": es que no se sabe. Al final. */
  it("sends files with no date to the end", () => {
    const sorted = byCaptureDate([
      item("NODATE.JPG", null),
      item("OLD.JPG", 1_000),
      item("NEW.JPG", 9_000),
    ]);

    expect(names(sorted)).toEqual(["NEW.JPG", "OLD.JPG", "NODATE.JPG"]);
  });

  it("orders several dateless files by name among themselves", () => {
    const sorted = byCaptureDate([item("B.JPG", null), item("A.JPG", null)]);

    expect(names(sorted)).toEqual(["A.JPG", "B.JPG"]);
  });

  /* Volver a escanear la misma tarjeta tiene que dar la misma pantalla.
   * Un orden que cambia solo parece un fallo aunque no lo sea. */
  it("is stable: the same input always gives the same order", () => {
    const input = [
      item("C.JPG", 5_000),
      item("A.JPG", 5_000),
      item("D.JPG", null),
      item("B.JPG", 7_000),
    ];

    expect(names(byCaptureDate(input))).toEqual(names(byCaptureDate([...input].reverse())));
  });

  /* No muta lo que recibe: el store guarda ese array y zustand compara
   * por identidad para decidir si repinta. */
  it("does not touch the array it was given", () => {
    const input = [item("OLD.JPG", 1_000), item("NEW.JPG", 9_000)];

    const sorted = byCaptureDate(input);

    expect(names(input)).toEqual(["OLD.JPG", "NEW.JPG"]);
    expect(sorted).not.toBe(input);
  });

  it("handles an empty library", () => {
    expect(byCaptureDate([])).toEqual([]);
  });
});
