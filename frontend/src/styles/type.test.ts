/* Un tamaño de letra por papel.
 *
 * Con dos tamaños casi iguales en el mismo cuadro, la pantalla parece hecha a
 * trozos. El pequeño es solo para lo que va pegado a una miniatura. */

// @ts-expect-error — sin `@types/node` a propósito, como `vite.config.ts`.
import { readdirSync, readFileSync } from "node:fs";
// @ts-expect-error — ídem.
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const RULES = (readdirSync(ROOT, { recursive: true }) as string[])
  .filter((path) => path.endsWith(".css") && !path.includes("tokens."))
  .flatMap((path) => [...(readFileSync(ROOT + path, "utf8") as string).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)])
  .flatMap(([, selector, body]) => [...body.matchAll(/font(?:-size)?:\s*([^;]+);/g)].map(([, value]) => ({ selector: selector.trim(), value })));

it("todo tamaño sale de un token", () => {
  expect(RULES.length).toBeGreaterThan(40);
  expect(RULES.filter(({ value }) => value !== "inherit" && !/^var\(--cv-fs-\w+\)/.test(value))).toEqual([]);
});

it("el pequeño solo va pegado a una miniatura", () => {
  const small = RULES.filter(({ value }) => value.includes("--cv-fs-small")).map(({ selector }) => selector);
  expect(small.sort()).toEqual([".cell-dur", ".cell-meta", ".cell-name", ".seek-peek-time", ".video-strip-ext", ".viewer-thumb span"]);
});
