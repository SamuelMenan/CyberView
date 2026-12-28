/* @vitest-environment jsdom */

/* El recorrido del carrete, que es lo que hacen las flechas del visor y
 * los botones de anterior/siguiente del pie.
 *
 * Lo que se prueba aquí no es que un `+1` sume: son los tres sitios donde
 * un recorrido escrito a ojo se rompe sin avisar.
 *
 *   los bordes    `índice - 1` desde el primero se sale de la lista sin
 *                 lanzar nada — devuelve `undefined`, y lo que falla es
 *                 tres líneas más abajo, al leerle el `id`.
 *   el filtro     con VIDEOS activo, el siguiente tiene que ser un vídeo.
 *                 Recorrer la lista en crudo saltaría a una foto que la
 *                 pantalla no está enseñando.
 *   la búsqueda   igual, y es el que se olvidó: el visor filtraba por
 *                 riel y la cuadrícula por riel Y búsqueda, así que con
 *                 algo escrito en el buscador las dos listas ya no eran
 *                 la misma.
 *
 * Necesita un DOM porque `renderHook` monta un componente. Ver la nota de
 * `useScan.test.ts`: el entorno se pide por archivo y no en la
 * configuración, para no cargar jsdom en los que no lo usan.
 */

import { renderHook, act } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useReel } from "./useReel";
import { useLibrary } from "./library";
import { useSelection } from "./selection";
import { useSettings } from "./settings";
import { useUi } from "./ui";
import type { MediaItem } from "../types/media";

function item(id: string, kind: MediaItem["kind"], fileName: string): MediaItem {
  return { id, path: `E:\\DCIM\\${fileName}`, fileName, size: 1024, modified: null, kind, rating: 0, turns: 0, imported: false };
}

/* Mezclados a propósito: con las fotos por un lado y los vídeos por otro,
 * un recorrido que ignore el filtro pasaría el test por casualidad. */
const ITEMS = [
  item("a", "image", "DSC00001.JPG"),
  item("b", "video", "MOV00002.MP4"),
  item("c", "image", "DSC00003.JPG"),
  item("d", "video", "MOV00004.MP4"),
];

beforeEach(() => {
  useLibrary.getState().reset();
  useLibrary.getState().addBatch(ITEMS);
  useUi.setState({ filter: "all", search: "" });
  useSelection.getState().select(null);
});

/** Qué archivo queda seleccionado después de moverse `delta` puestos. */
function after(delta: number): string | null {
  const { result } = renderHook(() => useReel());
  act(() => result.current.step(delta));
  return useSelection.getState().selectedId;
}

describe("el carrete", () => {
  it("pasa al siguiente y al anterior", () => {
    useSelection.getState().select("b");
    expect(after(1)).toBe("c");

    useSelection.getState().select("b");
    expect(after(-1)).toBe("a");
  });

  /* En un carrete de cámara la última lleva a la primera. Parar en seco
   * al final parece que se ha roto, y además es donde un `índice - 1` se
   * sale de la lista. */
  it("da la vuelta por los dos extremos", () => {
    useSelection.getState().select("d");
    expect(after(1)).toBe("a");

    useSelection.getState().select("a");
    expect(after(-1)).toBe("d");
  });

  it("con VIDEOS activo no salta a una foto", () => {
    useUi.setState({ filter: "video" });
    useSelection.getState().select("b");

    /* Sin filtro el siguiente sería "c", que es una foto. */
    expect(after(1)).toBe("d");
    useSelection.getState().select("d");
    expect(after(1)).toBe("b");
  });

  it("con algo escrito en la búsqueda recorre solo lo que casa", () => {
    useUi.setState({ search: "MOV" });
    useSelection.getState().select("b");

    expect(after(1)).toBe("d");
  });

  /* Sin selección no hay desde dónde contar, y con un solo archivo no hay
   * a dónde ir: en los dos casos los botones del pie salen apagados. */
  it("no se puede andar sin selección ni con un solo archivo", () => {
    const sinNada = renderHook(() => useReel());
    expect(sinNada.result.current.canStep).toBe(false);

    useSelection.getState().select("b");
    useUi.setState({ search: "MOV00002" });
    const conUno = renderHook(() => useReel());
    expect(conUno.result.current.items).toHaveLength(1);
    expect(conUno.result.current.canStep).toBe(false);
  });

  /* Y andar sin selección no elige nada por su cuenta: un botón que
   * selecciona el primer archivo de la tarjeta al pulsarlo es una
   * sorpresa, no una navegación. */
  it("andar sin selección no hace nada", () => {
    expect(after(1)).toBeNull();
  });

  it("lo seleccionado que el filtro esconde deja el carrete sin actual", () => {
    useSelection.getState().select("a");
    useUi.setState({ filter: "video" });

    const { result } = renderHook(() => useReel());
    expect(result.current.index).toBe(-1);
    expect(result.current.current).toBeUndefined();
  });
});

describe("orden y filtros", () => {
  const names = () => renderHook(() => useReel()).result.current.items.map(({ id }) => id).join("");
  beforeEach(() => {
    useSettings.setState({ sortBy: "date", sortReversed: false });
    useUi.setState({ minRating: 0, onlyNew: false, view: "library" });
  });

  it("ordena por lo que se pida, y al revés", () => {
    useSettings.setState({ sortBy: "name" });
    expect(names()).toBe("acbd");
    useSettings.setState({ sortReversed: true });
    expect(names()).toBe("dbca");
  });

  it("usa la fecha de captura solo cuando las sabe todas", () => {
    const taken = (id: string, day: number) => ({ id, takenAt: `2012-09-${day}T10:00:00`, width: null, height: null, camera: null, duration: null });
    useLibrary.getState().addDetails([taken("a", 11), taken("b", 14)], false);
    expect(names()).toBe("abcd");
    useLibrary.getState().addDetails([taken("c", 13), taken("d", 12)], true);
    expect(names()).toBe("bcda");
  });

  it("enseña las puntuadas y las que faltan por importar", () => {
    useLibrary.getState().setRatings(new Map([["a", 2], ["d", 5]]));
    useLibrary.getState().markImported(new Set(["E:\\DCIM\\DSC00001.JPG"]));
    useUi.setState({ minRating: 2 });
    expect(names()).toBe("ad");
    useUi.setState({ onlyNew: true });
    expect(names()).toBe("d");
  });

  it("la que se está mirando no desaparece al quitarle estrellas", () => {
    useLibrary.getState().setRatings(new Map([["a", 5], ["b", 5]]));
    useSelection.getState().select("a");
    useUi.setState({ minRating: 5, view: "viewer" });
    useLibrary.getState().setRatings(new Map([["a", 1]]));
    expect(names()).toBe("ab");
    useUi.setState({ view: "library" });
    expect(names()).toBe("b");
  });
});
