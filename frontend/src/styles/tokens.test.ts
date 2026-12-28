// @ts-expect-error — el proyecto no trae `@types/node` a propósito; mismo
// recurso que `vite.config.ts` usa para `node:process`.
import { readdirSync, readFileSync, statSync } from "node:fs";

// @ts-expect-error — ídem.
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/* Que ningún `var(--cv-…)` apunte a un token que no existe.
 *
 * Esto es la red que faltaba. Al limpiar los tokens sin usar, un
 * comentario de cabecera que ya venía cerrado se quedó con cuatro líneas
 * de cuerpo colgando detrás; el `*` suelto invalidó lo que seguía y se
 * llevó por delante `--cv-select`. La fila seleccionada del panel se
 * quedó transparente y el borde de la celda cambió de color.
 *
 * CSS no da error por esto —una `var()` sin declarar simplemente no
 * pinta— y ni tsc ni los tests decían nada. Se encontró mirando una
 * captura, que es exactamente la forma de encontrarlo que no escala.
 *
 * Se lee del disco y no con `import.meta.glob`: un `.css` pedido con
 * `?raw` —y también con `?inline`— vuelve como cadena VACÍA, porque en
 * Node el plugin de CSS de Vite no produce texto. El test pasaba en
 * verde sin haber leído una sola declaración, que es la peor forma de
 * pasar. Por eso el primer caso comprueba que se ha leído algo.
 *
 * Y como texto, no por el DOM: hace falta saber qué DECLARA cada
 * archivo, y el DOM resuelve el valor final y se traga el fallo.
 */

const ROOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\\/g, "/").replace(/\/$/, "");

function walk(dir: string): string[] {
  const entries = readdirSync(dir) as string[];

  return entries.flatMap((entry: string) => {
    const path = `${dir}/${entry}`;
    return (statSync(path) as { isDirectory(): boolean }).isDirectory()
      ? walk(path)
      : [path];
  });
}

/* Los propios tests quedan fuera: este archivo lleva `var(--cv-` dentro
 * de sus expresiones regulares y se encontraría a sí mismo. */
const FILES = walk(ROOT)
  .filter((path) => /\.(css|tsx?)$/.test(path) && !/\.test\.tsx?$/.test(path))
  .map((path) => [path, readFileSync(path, "utf8") as string] as const);

const DECLARATION = /^[ \t]*(--cv-[a-z0-9-]+)[ \t]*:/gm;
const REFERENCE = /var\(\s*(--cv-[a-z0-9-]*)/g;

/* Los tokens son globales: da igual en qué archivo estén declarados. */
const declared = new Set<string>();
for (const [, source] of FILES) {
  for (const match of source.matchAll(DECLARATION)) declared.add(match[1]);
}

/* `GalleryCell.tsx` escribe `var(--cv-thumb-${size})`, así que lo que hay
 * en el archivo es el prefijo a secas: ni aparece nunca el literal
 * completo, ni el trozo que aparece es un token. Es el único caso del
 * programa y se nombra aquí, en vez de aflojar el test para todos. */
const DYNAMIC = /^--cv-thumb-$/;

describe("tokens", () => {
  /* El guardia del guardia: sin esto, leer cero archivos deja los otros
   * dos casos en verde sin haber mirado nada. */
  it("ha leído los archivos de tokens", () => {
    expect(declared.size).toBeGreaterThan(60);
    expect(declared.has("--cv-select")).toBe(true);
  });

  it("declara todos los que se usan", () => {
    const missing: string[] = [];

    for (const [path, source] of FILES) {
      for (const match of source.matchAll(REFERENCE)) {
        const token = match[1];
        if (!declared.has(token) && !DYNAMIC.test(token)) {
          missing.push(`${token} en ${path}`);
        }
      }
    }

    expect(missing).toEqual([]);
  });

  it("no guarda ninguno que nadie use", () => {
    /* Los dos del reparto de señal que `CLAUDE.md` reserva para cuando
     * haga falta: el error sobre chasis y el ámbar de aviso. */
    const reserved = new Set(["--cv-red-ink", "--cv-amber"]);
    const used = new Set(FILES.flatMap(([, source]) =>
      [...source.matchAll(REFERENCE)].map((match) => match[1])));
    const idle = [...declared].filter((token) =>
      !used.has(token) && !reserved.has(token) && !token.startsWith("--cv-thumb-") && token !== "--cv-scale");

    expect(idle).toEqual([]);
  });

  it("no declara ninguno dos veces en el mismo archivo", () => {
    const duplicates: string[] = [];

    for (const [path, source] of FILES) {
      const seen = new Set<string>();
      for (const match of source.matchAll(DECLARATION)) {
        if (seen.has(match[1])) duplicates.push(`${match[1]} en ${path}`);
        seen.add(match[1]);
      }
    }

    expect(duplicates).toEqual([]);
  });

  it("el tema oscuro solo declara color, nunca medidas", () => {
    /* `VISUAL.md` §6: alternar tema no mueve un píxel. Una métrica en el
     * archivo oscuro es la forma silenciosa de romper esa invariante. */
    const dark = FILES.find(([path]) => path.endsWith("tokens.dark.css"));
    expect(dark).toBeDefined();

    const metrics = [...(dark?.[1] ?? "").matchAll(/^[ \t]*(--cv-[a-z0-9-]+)[ \t]*:([^;]*);/gm)]
      .filter(([, , value]) => /var\(--cv-u\)|\d+px/.test(value))
      /* La sombra y el halo llevan px y son color, no medida: dicen
       * cuánta luz, no cuánto sitio. */
      .filter(([, name]) => !/^--cv-(glow|shell-shade|shell-drop|chrome-lift)/.test(name))
      .map(([, name]) => name);

    expect(metrics).toEqual([]);
  });
});
