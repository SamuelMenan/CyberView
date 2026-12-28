/* Quién puede conocer a quién.
 *
 * `app` une las piezas; `shell` es la carcasa y `features` las pantallas,
 * y no se conocen entre sí: por eso se puede cambiar una sin romper la
 * otra. Si esto falla, el import va al revés — no se amplía la lista. */

// @ts-expect-error — sin `@types/node` a propósito, como `vite.config.ts`.
import { readdirSync, readFileSync } from "node:fs";
// @ts-expect-error — ídem.
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const ALLOWED: Record<string, string[]> = {
  types: [],
  utils: ["types"],
  ".": [],
  services: ["types", "utils", "."],
  store: ["services", "types", "utils", "."],
  ui: ["types", "utils", "."],
  shell: ["ui", "store", "services", "types", "utils", "."],
  features: ["ui", "store", "services", "types", "utils", "."],
  dev: ["store", "services", "types", "utils", "."],
  app: ["shell", "features", "ui", "store", "services", "types", "utils", "styles", "dev", "."],
};

const ROOT = fileURLToPath(new URL(".", import.meta.url)).replace(/\\/g, "/");
const FILES = (readdirSync(ROOT, { recursive: true }) as string[])
  .map((path) => path.replace(/\\/g, "/"))
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path));

const layerOf = (path: string) => (path.includes("/") ? path.split("/")[0] : ".");

/** Los archivos de casa que importa `path`, relativos a `src/`. */
function importsOf(path: string): string[] {
  const text = readFileSync(ROOT + path, "utf8") as string;
  return [...text.matchAll(/(?:from\s+|import\s+|import\()"(\.[^"]+)"/g)]
    .map(([, spec]) => new URL(spec, `file:///${path}`).pathname.slice(1));
}

it("solo se importa hacia abajo", () => {
  expect(FILES.length).toBeGreaterThan(60);
  const wrong = FILES.flatMap((path) => {
    const from = layerOf(path);
    return importsOf(path)
      .filter((target) => layerOf(target) !== from && !ALLOWED[from]?.includes(layerOf(target)))
      .map((target) => `${path} → ${target}`);
  });
  expect(wrong).toEqual([]);
});

/* Una pantalla no mete la mano en otra. Lo que comparten dos vive en
 * `features/shared`. */
it("las pantallas no se importan entre sí", () => {
  const feature = (path: string) => path.split("/")[1];
  const wrong = FILES.filter((path) => path.startsWith("features/")).flatMap((path) =>
    importsOf(path)
      .filter((target) => target.startsWith("features/")
        && feature(target) !== feature(path) && feature(target) !== "shared")
      .map((target) => `${path} → ${target}`));
  expect(wrong).toEqual([]);
});

it("no hay ciclos", () => {
  const graph = new Map(FILES.map((path) => [path.replace(/(\/index)?\.tsx?$/, ""), importsOf(path)]));
  const done = new Set<string>();
  const visit = (node: string, trail: string[]): string[] | null => {
    if (trail.includes(node)) return [...trail.slice(trail.indexOf(node)), node];
    if (done.has(node)) return null;
    for (const next of graph.get(node) ?? []) {
      const cycle = visit(next, [...trail, node]);
      if (cycle) return cycle;
    }
    done.add(node);
    return null;
  };
  for (const node of graph.keys()) expect(visit(node, [])).toBeNull();
});
