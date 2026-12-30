/* Las licencias de todo lo que va dentro del programa.
 *
 *   npm run licenses
 *
 * Escribe `src-tauri/THIRD-PARTY-LICENSES.txt`, que el instalador deja junto
 * al programa. Corre solo antes de cada `tauri build`, así que la lista es
 * siempre la de las versiones que se compilan. Va en git porque Tauri exige
 * que exista para compilar.
 *
 * Si una librería no trae el texto de su licencia y no hay un sustituto
 * aprobado aquí, falla: vale más no compilar que callárselo. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "src-tauri/THIRD-PARTY-LICENSES.txt");
const read = (file) => fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim();
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : 1);

const MIT = read(path.join(ROOT, "LICENSE")).split("\n").slice(4).join("\n");
const mitOf = (holder) => `MIT License\n\nCopyright (c) ${holder}\n\n${MIT}`;

/* Con varias licencias a elegir se elige la MIT. */
function textsIn(folder) {
  const files = fs.readdirSync(folder).filter((name) => /^(licen[sc]e|copying|notice|unlicense|copyright)/i.test(name) && fs.statSync(path.join(folder, name)).isFile());
  const mit = files.filter((name) => /mit/i.test(name));
  const chosen = mit.length ? files.filter((name) => mit.includes(name) || /^(notice|copyright)/i.test(name)) : files;
  return chosen.sort().map((name) => read(path.join(folder, name)));
}

function crates() {
  const metadata = JSON.parse(execFileSync("cargo", ["metadata", "--locked", "--format-version", "1", "--filter-platform", "x86_64-pc-windows-msvc", "--manifest-path", path.join(ROOT, "src-tauri/Cargo.toml")], { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "inherit"] }));
  const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
  /* Lo que solo sirve para compilar o para las pruebas no va dentro. */
  const inside = new Set();
  const visit = (id) => {
    if (inside.has(id)) return;
    inside.add(id);
    for (const dep of nodes.get(id).deps) if (dep.dep_kinds.some(({ kind }) => kind === null)) visit(dep.pkg);
  };
  visit(metadata.resolve.root);
  return metadata.packages
    .filter(({ id }) => inside.has(id) && id !== metadata.resolve.root)
    .map(({ name, version, license, authors, manifest_path }) => ({
      name, version, license, url: `https://crates.io/crates/${name}/${version}`,
      holder: authors.map((author) => author.replace(/\s*<.*?>/, "")).join(", ") || `the ${name} authors`,
      texts: textsIn(path.dirname(manifest_path)),
    }));
}

function packages() {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8")).packages;
  return Object.entries(lock).filter(([key, { dev }]) => key && !dev).map(([key, { version, license }]) => {
    const name = key.replace(/^.*node_modules\//, "");
    return { name, version, license, url: `https://www.npmjs.com/package/${name}/v/${version}`, holder: `the ${name} authors`, texts: textsIn(path.join(ROOT, key)) };
  });
}

const rust = crates().sort(byName);
const npm = packages().sort(byName);
const all = [...rust, ...npm];

const sameLicense = (license) => all.find((item) => item.license === license && item.texts.length)?.texts;
for (const item of all) {
  if (item.texts.length) continue;
  if (/\bMIT\b/.test(item.license)) item.texts = [mitOf(item.holder)];
  else if (item.license === "MPL-2.0") item.texts = sameLicense("MPL-2.0");
  else if (item.name === "alloc-stdlib") item.texts = all.find(({ name }) => name === "alloc-no-stdlib").texts;
  if (!item.texts?.length) throw new Error(`${item.name} ${item.version} (${item.license}) no trae el texto de su licencia.`);
}

const RULE = "=".repeat(72);
const heading = (text) => `${RULE}\n${text}\n${RULE}`;
const list = (items) => items.map(({ name, version, license, url }) => `${name} ${version}\n  ${license}\n  ${url}`).join("\n");

const users = new Map();
for (const { name, version, texts } of all) for (const text of texts) users.set(text, [...(users.get(text) ?? []), `${name} ${version}`]);

const mozilla = rust.filter(({ license }) => /MPL/.test(license));
const parts = [
  read(path.join(ROOT, "THIRD-PARTY-NOTICES.txt")),
  heading("Rust libraries"), list(rust),
  heading("JavaScript libraries"), list(npm),
  heading("Source code of the MPL-2.0 libraries"),
  `These are used unmodified. Their source code is available at:\n\n${mozilla.map(({ url }) => url).join("\n")}`,
  heading("License texts"),
  `The Rust standard library\n\n${mitOf("The Rust Project Developers")}`,
  read(path.join(ROOT, "frontend/tools/webview2-loader-license.txt")),
  ...[...users].map(([text, names]) => `${"-".repeat(72)}\nUsed by: ${names.join(", ")}\n${"-".repeat(72)}\n\n${text}`),
  heading("GNU Lesser General Public License 2.1 (camera pictures)"),
  read(path.join(ROOT, "frontend/public/cameras/LGPL-2.1.txt")),
];
fs.writeFileSync(OUT, `${parts.join("\n\n")}\n`);
console.log(`${rust.length} librerías de Rust y ${npm.length} de JavaScript, ${users.size} textos.`);
