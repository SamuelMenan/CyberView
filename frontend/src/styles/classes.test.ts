/* Cada clase tiene un solo archivo.
 *
 * Con la misma clase en dos, cambiar uno rompe al otro sin avisar, y quien
 * gana depende del orden en que se carguen. Un estado (`is-…`) sí puede
 * repetirse, siempre pegado a la clase de su dueño. */

// @ts-expect-error — sin `@types/node` a propósito, como `vite.config.ts`.
import { readdirSync, readFileSync } from "node:fs";
// @ts-expect-error — ídem.
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => (readFileSync(ROOT + path, "utf8") as string).replace(/\/\*[\s\S]*?\*\//g, "");
const PATHS = (readdirSync(ROOT, { recursive: true }) as string[]).map((path) => path.replace(/\\/g, "/"));

/** Cada selector con el archivo que lo escribe. */
const SELECTORS = PATHS.filter((path) => path.endsWith(".css")).flatMap((path) =>
  [...read(path).matchAll(/([^{};]+)\{/g)]
    .map(([, selector]) => selector.trim())
    .filter((selector) => !selector.startsWith("@"))
    .map((selector) => ({ path, selector })));
const classesIn = (selector: string) => [...selector.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(([, name]) => name);

it("cada clase se escribe en un solo archivo", () => {
  const owners = new Map<string, Set<string>>();
  for (const { path, selector } of SELECTORS) {
    for (const name of classesIn(selector)) {
      if (!name.startsWith("is-")) owners.set(name, (owners.get(name) ?? new Set()).add(path));
    }
  }
  expect(owners.size).toBeGreaterThan(100);
  expect([...owners].filter(([, paths]) => paths.size > 1).map(([name, paths]) => `${name}: ${[...paths].join(", ")}`)).toEqual([]);
});

it("un estado va siempre pegado a su dueño", () => {
  expect(SELECTORS.filter(({ selector }) => /(^|[\s,>+~(])\.is-/.test(selector))).toEqual([]);
});

/* Una clase sin usar es peor que ruido: alguien la edita esperando ver
 * algo. Las que se componen (`is-${estado}`) se nombran aquí. */
const COMPOSED = ["is-new", "is-conflict", "is-identicalDuplicate"];

it("no hay clases que nadie usa", () => {
  const code = PATHS.filter((path) => /\.tsx?$/.test(path) && !path.includes(".test.")).map(read).join("\n");
  const names = new Set(SELECTORS.flatMap(({ selector }) => classesIn(selector)));
  expect([...names].filter((name) => !COMPOSED.includes(name)
    && !new RegExp(`(^|[^\\w-])${name}($|[^\\w-])`).test(code))).toEqual([]);
});
