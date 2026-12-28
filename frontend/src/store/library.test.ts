/* El store de la biblioteca.
 *
 * Se prueba sobre todo una cosa, y es la que faltaba: que al terminar el
 * escaneo **se ordene**. `byCaptureDate` puede estar perfecto y no
 * llamarlo nadie — que es exactamente lo que pasaba, con un comentario
 * prometiendo que "se ordena una vez al final" y ningún final.
 *
 * Aquí no hay doble de Tauri porque no hace falta: este módulo no habla
 * con Tauri. Esa separación es justamente lo que lo hace probable.
 */

import { beforeEach, describe, expect, it } from "vitest";

import { useLibrary } from "./library";
import type { MediaItem, ScanTotals } from "../types/media";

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

function totals(patch: Partial<ScanTotals> = {}): ScanTotals {
  return { dirs: 1, files: 0, bytes: 0, skipped: 0, cancelled: false, ...patch };
}

function names(): string[] {
  return useLibrary.getState().items.map((i) => i.fileName);
}

beforeEach(() => {
  useLibrary.getState().reset();
});

describe("useLibrary", () => {
  /* Durante el escaneo la cuadrícula se llena en el orden en que
   * `walkdir` pisa las carpetas. Es lo que permite enseñar los primeros
   * 200 archivos sin esperar a los 4.000. */
  it("keeps batches in arrival order while the scan runs", () => {
    useLibrary.getState().startScan("scan-1", "E:\\");
    useLibrary.getState().addBatch([item("C.JPG", 1_000), item("A.JPG", 9_000)]);
    useLibrary.getState().addBatch([item("B.JPG", 5_000)]);

    expect(names()).toEqual(["C.JPG", "A.JPG", "B.JPG"]);
  });

  /* Y al terminar se ordena, la única vez. Este es el test que habría
   * cazado el fallo. */
  it("sorts by capture date when the scan finishes", () => {
    useLibrary.getState().startScan("scan-1", "E:\\");
    useLibrary.getState().addBatch([item("OLD.JPG", 1_000), item("NEW.JPG", 9_000)]);
    useLibrary.getState().addBatch([item("MID.JPG", 5_000)]);

    useLibrary.getState().finishScan(totals({ files: 3 }));

    expect(names()).toEqual(["NEW.JPG", "MID.JPG", "OLD.JPG"]);
  });

  /* Un escaneo cancelado enseña lo que alcanzó a ver, y lo enseña
   * ordenado: quedarse con el orden a medias sería castigar al usuario
   * por haber cancelado. */
  it("sorts a cancelled scan too", () => {
    useLibrary.getState().startScan("scan-1", "E:\\");
    useLibrary.getState().addBatch([item("OLD.JPG", 1_000), item("NEW.JPG", 9_000)]);

    useLibrary.getState().finishScan(totals({ files: 2, cancelled: true }));

    expect(useLibrary.getState().status).toBe("cancelled");
    expect(names()).toEqual(["NEW.JPG", "OLD.JPG"]);
  });

  /* Empezar otro escaneo vacía lo anterior: dos tarjetas no se mezclan
   * en la misma cuadrícula. */
  it("clears the previous library when a new scan starts", () => {
    useLibrary.getState().startScan("scan-1", "E:\\");
    useLibrary.getState().addBatch([item("A.JPG", 1_000)]);
    useLibrary.getState().finishScan(totals({ files: 1 }));

    useLibrary.getState().startScan("scan-2", "F:\\");

    expect(names()).toEqual([]);
    expect(useLibrary.getState().root).toBe("F:\\");
    expect(useLibrary.getState().status).toBe("scanning");
  });

  it("forgets the scan id when it finishes, so there is nothing to cancel", () => {
    useLibrary.getState().startScan("scan-1", "E:\\");
    expect(useLibrary.getState().scanId).toBe("scan-1");

    useLibrary.getState().finishScan(totals());

    expect(useLibrary.getState().scanId).toBeNull();
  });

  it("collects skipped entries without aborting anything", () => {
    useLibrary.getState().startScan("scan-1", "E:\\");
    useLibrary.getState().addSkipped({ path: "E:\\DCIM\\bad", code: "access-denied" });
    useLibrary.getState().addBatch([item("A.JPG", 1_000)]);

    expect(useLibrary.getState().skipped).toHaveLength(1);
    expect(names()).toEqual(["A.JPG"]);
  });
});
