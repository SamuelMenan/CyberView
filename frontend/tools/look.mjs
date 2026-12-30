/* ¿Ha cambiado el aspecto?
 *
 *   npm run look:save     guarda cómo se ve ahora (la referencia)
 *   npm run look          compara lo de ahora con la referencia
 *   npm run look -- visor solo los casos cuyo nombre contenga «visor»
 *
 * Abre la interfaz con datos de muestra en un Edge oculto y compara, caso
 * por caso, cinco cosas:
 *
 *   trazo    el `d` exacto de la silueta. Sin margen.
 *   recorte  los puntos que recibiría SetWindowRgn. Sin margen.
 *   píxeles  la captura entera. Dos capturas de lo mismo varían hasta 4
 *            niveles de 255 en los degradados; más que eso es un cambio.
 *   cajas    la posición de cada elemento con clase.
 *   clics    quién recibe un clic en cada punto de una rejilla de 12px:
 *            una caja invisible mal puesta no se ve, pero se come clics.
 *
 * La referencia vive en `tools/look-reference/`, en git: es lo que protege
 * la forma de la carcasa. Depende de las fuentes y el Edge de cada equipo,
 * así que por eso no corre en GitHub. Si algo difiere NO se
 * vuelve a guardar para que pase: se busca la causa. */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, inflateSync } from "node:zlib";
import { createServer } from "vite";

const FRONT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STORE = path.join(FRONT, "..", ".look");
const REFERENCE = path.join(FRONT, "tools", "look-reference");
const args = process.argv.slice(2);
const saving = args[0] === "save";
const filter = args.find((arg) => arg !== "save");
const LANES = 6;
const NOISE = 4;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/* ── Los casos ─────────────────────────────────────────────────────── */

const label = (text) => `(((e) => { if (!e) throw new Error("no está en pantalla"); return e; })([...document.querySelectorAll("[aria-label]")].find(e => e.getAttribute("aria-label") === ${JSON.stringify(text)}))).click()`;
const text = (value) => `(((e) => { if (!e) throw new Error("no está en pantalla"); return e; })([...document.querySelectorAll("button")].find(e => e.textContent.trim() === ${JSON.stringify(value)}))).click()`;
const open = (name) => `(((e) => { if (!e) throw new Error("no está en pantalla"); return e; })([...document.querySelectorAll(".cell")].find(e => e.textContent.includes(${JSON.stringify(name)})))).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))`;
const found = (expression) => `(((e) => { if (!e) throw new Error("no está en pantalla"); return e; })(${expression}))`;
const cell = (name) => found(`[...document.querySelectorAll(".cell")].find(e => e.textContent.includes(${JSON.stringify(name)}))`);
/* Un clic normal y otro con Mayúsculas: el tramo entero. */
const several = (first, last, how = "shiftKey") => `(() => { ${cell(first)}.click(); ${cell(last)}.dispatchEvent(new MouseEvent("click", { bubbles: true, ${how}: true })); })()`;
const key = (name, ctrl = false) => `document.body.dispatchEvent(new KeyboardEvent("keydown", { key: ${JSON.stringify(name)}, ctrlKey: ${ctrl}, bubbles: true, cancelable: true }))`;
const press = (name) => `${found(`[...document.querySelectorAll("[aria-label]")].find(e => e.getAttribute("aria-label") === ${JSON.stringify(name)})`)}.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }))`;
const choice = (name) => `${found(`[...document.querySelectorAll("[role^=menuitem]")].find(e => e.textContent.startsWith(${JSON.stringify(name)}))`)}.click()`;
const viaMenu = (name, title = "Tools") => [
  `(() => { const t = document.querySelector("button[aria-haspopup=menu]:not([role=menuitem])"); const bar = [...document.querySelectorAll("[role=menubar] [role=menuitem]")].find(e => e.textContent.trim() === ${JSON.stringify(title)}); (bar ?? t).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" })); })()`,
  `(((e) => { if (!e) throw new Error("no está en pantalla"); return e; })([...document.querySelectorAll("[role=menu] [role=menuitem]")].find(e => e.textContent.trim().startsWith(${JSON.stringify(name)})))).click()`,
];
const PHOTO = open("DSC01233.JPG");
const VIDEO = [text("Videos"), open("MAH0100.MP4")];

const SCREENS = {
  bienvenida: { query: "&show=welcome" },
  "sin-tarjeta": { query: "&show=empty" },
  inicio: { query: "&source=1" },
  galeria: {},
  "panel-cerrado": { steps: [label("Hide Card Info")] },
  "visor-foto": { steps: [PHOTO] },
  "visor-estado": { steps: [PHOTO, label("Show Status Strip")] },
  "visor-tira": { steps: [PHOTO, label("Thumbnails")] },
  "visor-video": { steps: VIDEO },
  "visor-completa": { steps: [PHOTO, label("Full Screen")] },
  importar: { steps: [text("Import")] },
  copiando: { query: "&copying=1" },
  "a-salvo": { query: "&copying=done", steps: [text("Import")] },
  "sin-resultados": { query: "&search=nada" },
  ajustes: { steps: [text("Settings")] },
  cache: { steps: viaMenu("Cache") },
  diagnostico: { steps: viaMenu("Diagnostics") },
  acerca: { steps: viaMenu("About", "Help") },
  menu: { steps: viaMenu("Cache").slice(0, 1) },
  marcas: { query: "&marks=1", steps: [several("MAH0104.MP4", "DSC01232.JPG")] },
  "por-dias": { query: "&marks=1", settings: { groupByDay: true }, steps: [] },
  filtrada: { query: "&marks=1&rating=4" },
  comparar: { query: "&marks=1", steps: [several("DSC01209.JPG", "DSC01229.JPG", "ctrlKey"), key("d", true)] },
  resumen: { query: "&marks=1&show=summary" },
  atajos: { steps: [key("F1")] },
  "imagen-ajustes": { steps: [PHOTO, press("Viewer Options"), choice("Picture Settings")] },
  contextual: { steps: [`${cell("DSC01232.JPG")}.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 3 }))`] },
};
const CASES = [];
for (const [screen, spec] of Object.entries(SCREENS)) {
  for (const mode of ["min", "full"]) for (const theme of ["light", "dark"]) CASES.push({ screen, spec, mode, theme, scale: 2 });
}
/* La silueta a los extremos de la escala y con la pantalla de Windows al 125 %. */
for (const scale of [1.75, 2.75, 3.5]) CASES.push({ screen: "galeria", spec: SCREENS.galeria, mode: "min", theme: "light", scale });
CASES.push({ screen: "galeria", spec: SCREENS.galeria, mode: "min", theme: "light", scale: 2, dpr: 1.25 });
CASES.push({ screen: "galeria", spec: SCREENS.galeria, mode: "full", theme: "light", scale: 1.75 });
for (const item of CASES) item.name = `${item.screen}-${item.mode}-${item.theme}-${item.scale}${item.dpr ? `-dpr${item.dpr}` : ""}`;

/* ── Lo que contesta «Rust» ────────────────────────────────────────── */

function fakeBackend(mode) {
  window.__look = { shape: null };
  let next = 0;
  const now = Date.UTC(2011, 6, 14, 10, 5, 0);
  const answers = {
    "plugin:window|is_maximized": () => mode === "full",
    "plugin:window|outer_position": () => ({ x: 100, y: 100 }),
    "plugin:window|inner_position": () => ({ x: 103, y: 104 }),
    "plugin:event|listen": () => ++next,
    "plugin:app|version": () => "1.0.0",
    detect_camera: () => "SONY DSC-H70",
    set_window_shape: ({ points }) => { window.__look.shape = points; return null; },
    clear_window_shape: () => { window.__look.shape = "rectangulo"; return null; },
    default_destination: () => "C:\\Users\\Demo\\Pictures\\CyberView",
    cache_report: () => ({ thumbs: 128450000, thumbsBudget: 536870912 }),
    read_metadata: ({ path }) => /\.MP4$/i.test(path) ? { make: null, model: null, width: 1280, height: 720, iso: null, exposureTime: null, fNumber: null, focalLength: null, takenAt: "2011-07-14T10:05:00", dateIsFallback: false, fields: [["Duration", "32.5"], ["FrameRate", "29.97"], ["Bitrate", "7548504"], ["Codec", "MPEG-4"]].map(([tag, value]) => ({ tag, ifd: "Video", value })) } : ({ make: "SONY", model: "DSC-H70", width: 4608, height: 3456, iso: 80, exposureTime: "1/250", fNumber: 3.5, focalLength: 4.25, takenAt: "2011-07-14T10:05:00", dateIsFallback: false, fields: [{ tag: "ExposureBiasValue", ifd: "Exif", value: "0 EV" }, { tag: "Flash", ifd: "Exif", value: "Off" }] }),
    read_histogram: () => { const curve = Array.from({ length: 64 }, (_, i) => 0.8 * Math.exp(-(((i - 19) / 8) ** 2)) + 0.95 * Math.exp(-(((i - 44) / 7) ** 2)) + 0.03); return { light: curve, red: curve, green: curve, blue: curve }; },
    cancel_plan: () => false,
    plan_import: ({ sources, destination }) => {
      const entries = sources.map((source, i) => {
        const fileName = source.split("\\").pop();
        const status = i % 9 === 3 ? "conflict" : i % 9 === 5 ? "identicalDuplicate" : "new";
        return { id: `e${i}`, source, destination: `${destination}\\2011\\07\\${fileName}`, fileName, size: 1800000 + i * 1000, modified: now, status, existing: status === "new" ? null : { size: 1700000, modified: now } };
      });
      const count = (status) => entries.filter((entry) => entry.status === status).length;
      return { id: "plan", destinationRoot: destination, freeBytes: null, entries, totals: { new: count("new"), conflicts: count("conflict"), duplicates: count("identicalDuplicate"), skipped: 0, bytes: 71000000 } };
    },
  };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
    transformCallback: () => ++next,
    unregisterCallback: () => {},
    invoke: async (command, payload) => {
      if (answers[command]) return answers[command](payload);
      if (command.startsWith("plugin:")) return null;
      throw { code: "unexpected", message: "sin Rust" };
    },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
}

function collect() {
  const boxes = {};
  for (const element of document.querySelectorAll("body [class]")) {
    const names = typeof element.className === "string" ? element.className : element.getAttribute("class");
    const r = element.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    const box = [r.x, r.y, r.width, r.height].map((value) => Math.round(value * 100) / 100).join(" ");
    for (const name of names.split(/\s+/).filter(Boolean)) (boxes[name] ??= []).push(box);
  }
  const hits = [];
  for (let y = 6; y < innerHeight; y += 12) for (let x = 6; x < innerWidth; x += 12) {
    const at = document.elementFromPoint(x, y)?.closest("button,input,select,[role=menuitem],[role=slider],[data-tauri-drag-region]");
    hits.push(!at ? "-" : at.matches("[data-tauri-drag-region]") ? "arrastre" : at.getAttribute("aria-label") || at.textContent.trim().slice(0, 40) || at.tagName);
  }
  return { boxes, hits, columns: Math.ceil((innerWidth - 6) / 12), outline: document.querySelector("[data-shell-outline]")?.getAttribute("d"), shape: window.__look.shape };
}

/* ── El navegador ──────────────────────────────────────────────────── */

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "cv-look-"));
const edge = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find((file) => fs.existsSync(file));
if (!edge) throw new Error("No encuentro Microsoft Edge.");
const browser = spawn(edge, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars=false", "--force-color-profile=srgb", "--disable-gpu", "about:blank"], { stdio: "ignore" });

async function connect() {
  const file = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100 && !fs.existsSync(file); i += 1) await sleep(100);
  await sleep(100);
  const [port, route] = fs.readFileSync(file, "utf8").trim().split("\n");
  const socket = new WebSocket(`ws://127.0.0.1:${port}${route}`);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  let id = 0;
  const waiting = new Map();
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    const slot = waiting.get(data.id);
    if (!slot) return;
    waiting.delete(data.id);
    data.error ? slot.fail(new Error(data.error.message)) : slot.done(data.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    waiting.set(++id, { done, fail });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  return send;
}

async function look(send, url, item) {
  const { browserContextId } = await send("Target.createBrowserContext");
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const cdp = (method, params) => send(method, params, sessionId);
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(`${item.name}: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    return result.value;
  };
  const full = item.mode === "full";
  const size = full ? { width: 1920, height: 1032 } : { width: Math.round(734 * item.scale) + 20 * item.scale, height: Math.round(442 * item.scale) + 28 * item.scale };
  await cdp("Page.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { ...size, deviceScaleFactor: item.dpr ?? 1, mobile: false, screenWidth: 1920, screenHeight: 1080 });
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }, { name: "prefers-color-scheme", value: "light" }] });
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `if (location.protocol === "http:") { localStorage.setItem("cv.settings", JSON.stringify(${JSON.stringify({ theme: item.theme, ...item.spec.settings })})); (${fakeBackend})("${item.mode}"); }` });
  await cdp("Page.navigate", { url: `${url}?demo=1&mode=${item.mode}&scale=${item.scale}${item.spec.query ?? ""}` });
  for (let i = 0; i < 150; i += 1) {
    if (await evaluate(`!!document.querySelector("[data-shell-outline]") && document.fonts.status === "loaded" && [...document.images].every((e) => e.complete)`).catch(() => false)) break;
    await sleep(100);
  }
  await sleep(400);
  for (const step of item.spec.steps ?? []) { await evaluate(`void (${step})`); await sleep(350); }
  /* Quieto del todo: dos capturas seguidas iguales. */
  let shot = "";
  for (let i = 0; i < 12; i += 1) {
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    if (data === shot) break;
    shot = data;
    await sleep(250);
  }
  const facts = await evaluate(`(${collect})()`);
  await send("Target.disposeBrowserContext", { browserContextId });
  return { ...facts, png: Buffer.from(shot, "base64") };
}

/* ── Comparar ──────────────────────────────────────────────────────── */

function pixels(png) {
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20), channels = png[25] === 6 ? 4 : 3;
  const parts = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(png.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(parts)), stride = width * channels, out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const kind = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? out[y * stride + x - channels] : 0;
      const up = y ? out[(y - 1) * stride + x] : 0;
      const corner = y && x >= channels ? out[(y - 1) * stride + x - channels] : 0;
      let guess = 0;
      if (kind === 1) guess = left;
      else if (kind === 2) guess = up;
      else if (kind === 3) guess = (left + up) >> 1;
      else if (kind === 4) {
        const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner);
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      out[y * stride + x] = raw[y * (stride + 1) + 1 + x] + guess;
    }
  }
  return { width, height, channels, data: out };
}

function comparePixels(before, after) {
  if (before.equals(after)) return null;
  const a = pixels(before), b = pixels(after);
  if (a.width !== b.width || a.height !== b.height) return `tamaño ${a.width}×${a.height} → ${b.width}×${b.height}`;
  let count = 0, worst = 0, x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
  for (let y = 0; y < a.height; y += 1) for (let x = 0; x < a.width; x += 1) {
    let delta = 0;
    for (let c = 0; c < 3; c += 1) delta = Math.max(delta, Math.abs(a.data[(y * a.width + x) * a.channels + c] - b.data[(y * a.width + x) * b.channels + c]));
    if (delta <= NOISE) continue;
    count += 1; worst = Math.max(worst, delta);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return count ? `${count} píxeles distintos (máx. ${worst}) en x ${x0}–${x1}, y ${y0}–${y1}` : null;
}

function compare(before, after) {
  const found = [];
  if (before.outline !== after.outline) found.push(`TRAZO distinto`);
  if (JSON.stringify(before.shape) !== JSON.stringify(after.shape)) found.push(`RECORTE distinto (${before.shape?.length} → ${after.shape?.length} puntos)`);
  const seen = comparePixels(before.png, after.png);
  if (seen) found.push(seen);
  /* Lo que cae entero por debajo de la ventana no se ve: una lista larga
   * puede montarlo o no. Lo demás, exacto. */
  const height = before.png.readUInt32BE(20);
  const visible = (boxes) => (boxes ?? []).filter((box) => Number(box.split(" ")[1]) < height);
  const moved = Object.keys(before.boxes).filter((name) => after.boxes[name] && String(visible(before.boxes[name])) !== String(visible(after.boxes[name])));
  for (const name of moved.slice(0, 6)) {
    const [was, is] = [visible(before.boxes[name]), visible(after.boxes[name])];
    const index = Math.max(0, was.findIndex((box, i) => box !== is[i]));
    found.push(`caja .${name}: ${was[index]} → ${is[index]}`);
  }
  if (moved.length > 6) found.push(`… y ${moved.length - 6} cajas más`);
  const clicks = before.hits.flatMap((who, i) => (who === after.hits[i] || (who === "-" && after.hits[i] === "arrastre") ? [] : [i]));
  if (clicks.length) {
    const i = clicks[0];
    found.push(`${clicks.length} puntos con otro clic; p. ej. (${(i % before.columns) * 12 + 6}, ${Math.floor(i / before.columns) * 12 + 6}): ${before.hits[i]} → ${after.hits[i]}`);
  }
  return found;
}

/* ── Marcha ────────────────────────────────────────────────────────── */

const started = Date.now();
const server = await createServer({ root: FRONT, configFile: path.join(FRONT, "vite.config.ts"), logLevel: "error", server: { port: 14210, strictPort: false, hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls.local[0];
let bad = 0;
try {
  const send = await connect();
  const queue = CASES.filter((item) => !filter || item.name.includes(filter));
  if (!queue.length) throw new Error(`Ningún caso contiene «${filter}».`);
  const total = queue.length;
  fs.mkdirSync(path.join(STORE, "ahora"), { recursive: true });
  fs.mkdirSync(REFERENCE, { recursive: true });
  /* El primero solo, para que Vite prepare las dependencias una vez. */
  await look(send, url, queue[0]);
  await Promise.all(Array.from({ length: LANES }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const now = await look(send, url, item);
      const target = path.join(saving ? REFERENCE : path.join(STORE, "ahora"), item.name);
      const { png, ...facts } = now;
      fs.writeFileSync(`${target}.png`, png);
      fs.writeFileSync(`${target}.json.z`, deflateSync(JSON.stringify(facts)));
      if (saving) { console.log("guardado", item.name, createHash("sha256").update(png).digest("hex").slice(0, 8)); continue; }
      const kept = path.join(REFERENCE, item.name);
      if (!fs.existsSync(`${kept}.png`)) { bad += 1; console.log(`? ${item.name}: sin referencia`); continue; }
      const before = { ...JSON.parse(inflateSync(fs.readFileSync(`${kept}.json.z`))), png: fs.readFileSync(`${kept}.png`) };
      const found = compare(before, now);
      if (found.length) { bad += 1; console.log(`✗ ${item.name}\n    ${found.join("\n    ")}`); }
    }
  }));
  console.log(saving ? `${total} casos guardados` : `${total - bad} de ${total} casos idénticos`, `(${Math.round((Date.now() - started) / 1000)} s)`);
} catch (error) {
  bad = 1;
  console.error(error);
} finally {
  browser.kill();
  await server.close();
  await sleep(300);
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(bad ? 1 : 0);
