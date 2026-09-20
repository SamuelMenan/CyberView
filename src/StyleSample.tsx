import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import ShellFrame from "./components/ShellFrame";
import GalleryCell from "./components/GalleryCell";
import type { CellSize, CellState, CellKind } from "./components/GalleryCell";
import MetaPanel from "./components/MetaPanel";
import type { MediaMeta, MetaLabels } from "./components/MetaPanel";
import "./StyleSample.css";

/* ═══════════════════════════════════════════════════════════════════════
 * PÁGINA TEMPORAL — se borra en la sesión 5, junto con StyleSample.css y
 * el cambio en main.tsx. No es un componente de producto: no vive en
 * components/, no usa strings.ts y no llama a invoke().
 *
 * Su único trabajo es hacer visible PLAN §5 para poder juzgarlo con los
 * ojos antes de que ningún componente dependa de estos tokens.
 * ═══════════════════════════════════════════════════════════════════════ */

type Theme = "light" | "dark";

const TOKEN_GROUPS: { title: string; note?: string; tokens: string[] }[] = [
  {
    title: "Chasis",
    tokens: [
      "--cv-face",
      "--cv-face-grad",
      "--cv-hilite",
      "--cv-light",
      "--cv-shadow",
      "--cv-dark",
      "--cv-panel",
      "--cv-field",
    ],
  },
  {
    title: "Flotantes",
    note: "solo existen encima de otra cosa; --cv-band no cambia en oscuro",
    tokens: [
      "--cv-tooltip",
      "--cv-tooltip-ink",
      "--cv-overlay",
      "--cv-band",
    ],
  },
  {
    title: "Carcasa exterior",
    note: "sistema blando: degradados largos, sombreado suave, redondeado",
    tokens: [
      "--cv-shell",
      "--cv-shell-a",
      "--cv-shell-b",
      "--cv-shell-hilite",
      "--cv-shell-edge",
      "--cv-knob-grad",
      "--cv-orb-grad",
      "--cv-tile-grad",
      "--cv-rail",
      "--cv-rail-grad",
      "--cv-chrome",
      "--cv-chrome-grad",
      "--cv-chrome-deep",
    ],
  },
  {
    title: "Botones de ventana",
    note: "chapa de carcasa — no son --cv-amber ni --cv-red",
    tokens: [
      "--cv-win-min",
      "--cv-win-min-glyph",
      "--cv-win-close",
      "--cv-win-close-glyph",
    ],
  },
  {
    title: "Escenario",
    note: "--cv-stage-edge existe solo en oscuro",
    tokens: ["--cv-stage", "--cv-well", "--cv-well-line", "--cv-stage-edge"],
  },
  {
    title: "Acento",
    note: "no cambia en oscuro",
    tokens: ["--cv-blue-deep", "--cv-blue", "--cv-blue-lit", "--cv-select"],
  },
  {
    title: "OSD",
    note: "blanco = datos · ámbar = activo · verde = confirmado · rojo = error",
    tokens: [
      "--cv-osd",
      "--cv-osd-dim",
      "--cv-active",
      "--cv-phosphor",
      "--cv-amber",
      "--cv-red",
    ],
  },
  {
    title: "Tinta",
    note: "derivado — no está en PLAN §5.3",
    tokens: [
      "--cv-ink",
      "--cv-ink-dim",
      "--cv-ink-stage",
      "--cv-red-ink",
      "--cv-ink-on-select",
      "--cv-phosphor-dim",
      "--cv-focus",
    ],
  },
];

const METRICS = [
  "--cv-h-titlebar",
  "--cv-h-toolbar",
  "--cv-h-actionbar",
  "--cv-h-statusbar",
  "--cv-w-panel-left",
  "--cv-w-panel-right",
  "--cv-gutter",
  "--cv-grid",
  "--cv-fs-ui",
  "--cv-fs-tech",

  /* Carcasa. Son las que lee ShellFrame para trazar la silueta, así que
   * si alguna sale en 0 aquí, la figura sale rota allí. */
  "--cv-wing-out",
  "--cv-wing-top",
  "--cv-wing-bottom",
  "--cv-lip",
  "--cv-x-rail",
  "--cv-x-stage",
  "--cv-w-rail",
  "--cv-w-side",
  "--cv-h-shell-top",
  "--cv-h-readout",
  "--cv-h-transport",
  "--cv-tab-pitch",
  "--cv-tile",
  "--cv-orb",
  "--cv-win-btn",
  "--cv-radius-shell",
  "--cv-radius-shell-tl",
  "--cv-radius-chrome",
];

/* Lee el valor declarado de cada token de color. Así la etiqueta no puede
 * mentir: si un token no existe, o si el tema oscuro no lo redefine, se ve
 * aquí. Para colores basta getPropertyValue: devuelve el hex tal cual. */
function useResolvedColors(names: string[], theme: Theme) {
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    const cs = getComputedStyle(document.documentElement);
    const next: Record<string, string> = {};
    for (const n of names) next[n] = cs.getPropertyValue(n).trim() || "—";
    setValues(next);
    // names es constante de módulo; theme es lo que fuerza la relectura.
  }, [theme]);
  return values;
}

/* Las métricas NO se pueden leer con getPropertyValue: un custom property
 * computa a su valor sustituido pero sin evaluar, así que --cv-h-titlebar
 * devolvería la cadena "calc(22 * calc(1rem / 11))" en vez de "22px".
 * Para obtener píxeles reales hay que aplicar el token a un elemento y
 * dejar que el motor lo resuelva. */
function useMeasuredMetrics(names: string[], theme: Theme) {
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    const probe = document.createElement("div");
    probe.style.position = "absolute";
    probe.style.visibility = "hidden";
    probe.style.pointerEvents = "none";
    document.body.appendChild(probe);

    const next: Record<string, string> = {};
    for (const n of names) {
      probe.style.height = "var(" + n + ")";
      next[n] = getComputedStyle(probe).height || "—";
    }

    probe.remove();
    setValues(next);
  }, [theme]);
  return values;
}

function Swatch({ name, value }: { name: string; value: string }) {
  return (
    <div className="sw">
      <div className="sw-chip cv-in" style={{ background: "var(" + name + ")" }} />
      <div className="sw-meta">
        <span className="sw-name cv-selectable">{name}</span>
        <span className="sw-value cv-selectable">{value}</span>
      </div>
    </div>
  );
}

function Section({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="sec">
      <h2 className="sec-title">
        <span className="sec-n">{n}</span>
        {title}
      </h2>
      <div className="sec-body cv-out">{children}</div>
    </section>
  );
}

const RELIEF_SIZES = [24, 40, 64];

const RAIL_TABS = [
  "ALL MEDIA",
  "PHOTOS",
  "VIDEOS",
  "IMPORT",
  "SETTINGS",
];

/* ─── Datos de muestra (sección 8 y 9) ──────────────────────────────
 * Nombres y valores plausibles de una Cyber-shot. No salen de ningún
 * disco: esta página no llama a invoke(). */

type CellDemo = {
  key: string;
  props: {
    name: string;
    meta?: string;
    kind?: CellKind;
    state?: CellState;
    size?: CellSize;
    duration?: string;
  };
};

const GALLERY_DEMO: CellDemo[] = [
  { key: "a", props: { name: "DSC01234.JPG", meta: "2.4 MB", size: "md" } },
  {
    key: "b",
    props: {
      name: "DSC01235.JPG",
      meta: "2.1 MB",
      size: "md",
      state: "selected",
    },
  },
  {
    key: "c",
    props: {
      name: "MOV00012.MP4",
      meta: "18.7 MB",
      size: "md",
      kind: "video",
      duration: "00:32",
    },
  },
  {
    key: "d",
    props: { name: "DSC01236.JPG", size: "md", state: "loading" },
  },
  {
    key: "e",
    props: { name: "DSC01237_PANORAMA_WIDE.JPG", meta: "5.9 MB", size: "sm" },
  },
  { key: "f", props: { name: "DSC01238.JPG", meta: "3.0 MB", size: "lg" } },
];

const META_LABELS: MetaLabels = {
  title: "CAMERA INFORMATION",
  iso: "ISO",
  shutter: "SHUTTER",
  aperture: "APERTURE",
  focal: "FOCAL",
  resolution: "RESOLUTION",
  size: "SIZE",
  date: "DATE",
  time: "TIME",
  empty: "No metadata available for this file.",
};

const META_FULL: MediaMeta = {
  make: "SONY",
  model: "DSC-H70",
  megapixels: "12 MP",
  resolution: "4000 × 3000",
  fileSize: "2.41 MB",
  iso: "100",
  shutter: "1/250",
  aperture: "F3.5",
  focal: "5.0 mm",
  date: "12/09/2012",
  time: "14:32",
};

/* El caso normal de una foto que ha pasado por mensajería: se conserva el
 * tamaño y poco más. */
const META_PARTIAL: MediaMeta = {
  resolution: "1600 × 1200",
  fileSize: "184 KB",
  date: "03/02/2019",
};

function ShellMock() {
  return (
    <ShellFrame>
      {/* Banda superior: el marco asomando por encima del interior. No es
          una barra de título — la referencia no tiene ninguna. Es la zona
          de arrastre, y lo único que vive en ella es el orbe y los dos
          botones de ventana. */}
      <div className="shell-top" data-tauri-drag-region>
        <span className="orb" />
        <span className="win">
          {/* Solo minimizar y cerrar, como en la referencia. Maximizar se
              resuelve con doble clic en esta misma banda. */}
          <button className="win-btn is-min" type="button" title="Minimize">
            <i className="win-glyph">&minus;</i>
          </button>
          <button className="win-btn is-close" type="button" title="Close">
            <i className="win-glyph">&times;</i>
          </button>
        </span>
      </div>

      {/* "CARD INFO" es un rótulo SOBRE la carcasa, encima del panel, no
          una cabecera dentro de él. */}
      <div className="card-label">CARD INFO</div>

      {/* Columna de iconos: va sobre el saliente, por fuera del riel.
          Comparte paso con las pestañas (--cv-tab-pitch), así que la teja
          i y la pestaña i se leen como una sola fila. Sin glifos todavía. */}
      <div className="tiles">
        {RAIL_TABS.map((t) => (
          <span key={t} className="tile" />
        ))}
      </div>

      <div className="plate">
        <nav className="rail">
          {RAIL_TABS.map((t, i) => (
            <div key={t} className={i === 0 ? "rail-tab is-active" : "rail-tab"}>
              {t}
            </div>
          ))}
        </nav>

        {/* Un solo campo negro continuo: la ruta flota sobre él, no vive en
            una cabecera aparte. */}
        <div className="stage cv-in">
          <div className="stage-head cv-selectable">E:\ SONY_CARD</div>
        </div>

        <aside className="side cv-in">
          <div className="side-art cv-in" />
          <div className="side-row">
            <span className="side-name">DSC01234.JPG</span>
            <span className="side-t">2.4 MB</span>
          </div>
        </aside>

        {/* Franjas de lectura: negras, fósforo, mono a la derecha. Arrancan
            en el borde izquierdo del escenario, no debajo del riel. */}
        <div className="readout">
          <div className="readout-row">
            <span>SCAN COMPLETE</span>
            <span className="readout-t">TOTAL: 8:31</span>
          </div>
          <div className="readout-row is-lit">
            <span>342 PHOTOS &middot; 18 VIDEOS</span>
            <span className="readout-t">00:04.218</span>
          </div>
        </div>

        <div className="chrome">
          <button className="transport-btn" type="button" title="Import">
            <i className="transport-glyph" />
          </button>
          <div className="transport-bar cv-in">
            <div className="transport-fill" />
          </div>
          <span className="transport-time">01:47</span>
        </div>
      </div>
    </ShellFrame>
  );
}

export default function StyleSample() {
  const [theme, setTheme] = useState<Theme>("light");
  const [shellOnly, setShellOnly] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  /* Modo silueta: la ventana es transparente (tauri.conf.json), así que
   * poniendo el fondo del documento a transparent se ve el escritorio en
   * los huecos entre placas. Es la prueba real del contorno. */
  useEffect(() => {
    document.documentElement.setAttribute(
      "data-mode",
      shellOnly ? "shell" : "review",
    );
  }, [shellOnly]);

  const allTokens = TOKEN_GROUPS.flatMap((g) => g.tokens);
  const colors = useResolvedColors(allTokens, theme);
  const metrics = useMeasuredMetrics(METRICS, theme);

  if (shellOnly) {
    return (
      <div className="silhouette">
        <ShellMock />
        <button className="exit-shell" onClick={() => setShellOnly(false)}>
          VOLVER A LA MUESTRA
        </button>
      </div>
    );
  }

  return (
    <div className="sample">
      {/* Barra de título de 22px. Es obligatoria: la ventana está en
          decorations:false y sin un data-tauri-drag-region no se puede
          mover. De paso, primer vistazo a la titlebar real. */}
      <header className="titlebar cv-out" data-tauri-drag-region>
        <span className="titlebar-text" data-tauri-drag-region>
          CYBERVIEW — SISTEMA VISUAL
        </span>
        <span className="titlebar-actions">
          <button
            className="theme-toggle cv-out"
            onClick={() => setShellOnly(true)}
            title="Ver la silueta a tamaño de ventana"
          >
            SILUETA
          </button>
          <button
            className="theme-toggle cv-out"
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            title="Alternar claro / oscuro"
          >
            {theme === "light" ? "CLARO" : "OSCURO"}
          </button>
        </span>
      </header>

      <main className="scroll">
        <Section n={0} title="Carcasa y escenario">
          <div className="shell-wrap">
            <ShellMock />
          </div>
          <p className="hint">
            Reproducci&oacute;n de <code>referencias/referenciafinal.jpg</code>{" "}
            a tama&ntilde;o exacto: el cuerpo mide 708 &times; 442 unidades de
            dise&ntilde;o y el saliente a&ntilde;ade 26 por la izquierda, que a{" "}
            <code>--cv-scale: 1.75</code> son 1285 &times; 774&nbsp;px.
            La carcasa son <strong>dos placas</strong>: la superior, plana y
            m&aacute;s oscura, con el canto de arriba en platillo — baja sobre
            el escenario y vuelve a subir en el hombro derecho —; y debajo una
            base m&aacute;s clara que asoma en la esquina inferior izquierda,
            donde las dos barren hacia arriba con pendientes distintas.
            El canto de abajo tampoco es recto: la barra de transporte es{" "}
            <strong>alta a la izquierda</strong>, donde envuelve el
            bot&oacute;n de play, <strong>se estrecha</strong> hacia la mitad
            y sigue fina hasta el final — y el marco la acompa&ntilde;a,
            corriendo siempre 11&nbsp;du por debajo. Todo
            ello lo dibuja <code>ShellFrame</code>. El fondo oscuro de esta
            caja es &quot;fuera de la ventana&quot;: lo que se ve ah&iacute;
            es la silueta real.
          </p>
        </Section>

        <Section n={1} title="Tokens de color">
          {TOKEN_GROUPS.map((g) => (
            <div key={g.title} className="group">
              <h3 className="group-title">
                {g.title}
                {g.note ? <em className="group-note">{g.note}</em> : null}
              </h3>
              <div className="swatches">
                {g.tokens.map((t) => (
                  <Swatch key={t} name={t} value={colors[t] ?? "…"} />
                ))}
              </div>
            </div>
          ))}
        </Section>

        <Section n={2} title="Relieve: .cv-out y .cv-in">
          <h3 className="group-title">Sobre chasis</h3>
          <div className="relief-row">
            {RELIEF_SIZES.map((s) => (
              <div
                key={"o" + s}
                className="relief cv-out"
                style={{ width: s * 2, height: s }}
              >
                out
              </div>
            ))}
            {RELIEF_SIZES.map((s) => (
              <div
                key={"i" + s}
                className="relief cv-in"
                style={{ width: s * 2, height: s }}
              >
                in
              </div>
            ))}
          </div>

          <h3 className="group-title">Sobre escenario negro</h3>
          <div className="relief-row on-stage cv-in">
            {RELIEF_SIZES.map((s) => (
              <div
                key={"so" + s}
                className="relief cv-out"
                style={{ width: s * 2, height: s }}
              >
                out
              </div>
            ))}
            {RELIEF_SIZES.map((s) => (
              <div
                key={"si" + s}
                className="relief relief-well cv-in"
                style={{ width: s * 2, height: s }}
              >
                in
              </div>
            ))}
          </div>
        </Section>

        <Section n={3} title="Botón: tres estados y foco">
          <div className="btn-row">
            <div className="btn-cell">
              <button className="btn cv-out">IMPORT</button>
              <span className="btn-label">normal</span>
            </div>
            <div className="btn-cell">
              <button className="btn cv-out is-hover">IMPORT</button>
              <span className="btn-label">hover</span>
            </div>
            <div className="btn-cell">
              <button className="btn cv-out is-pressed">IMPORT</button>
              <span className="btn-label">pressed</span>
            </div>
            <div className="btn-cell">
              <button className="btn cv-out is-focus">IMPORT</button>
              <span className="btn-label">foco punteado</span>
            </div>
            <div className="btn-cell">
              <button className="btn cv-out">IMPORT</button>
              <span className="btn-label">en vivo: púlsalo y tabula</span>
            </div>
          </div>
        </Section>

        <Section n={4} title="Pozo hundido: lectura técnica">
          <div className="well cv-in">
            <div className="well-row">
              <span className="well-key">DSC01234.JPG</span>
              <span className="well-val">3072 × 2304</span>
            </div>
            <div className="well-row">
              <span className="well-key">TAMAÑO</span>
              <span className="well-val">2.41 MB</span>
            </div>
            <div className="well-row">
              <span className="well-key">ISO</span>
              <span className="well-val">100</span>
            </div>
            <div className="well-row">
              <span className="well-key">EXPOSICIÓN</span>
              <span className="well-val">1/160 f/2.8</span>
            </div>
            <div className="well-row">
              <span className="well-key">DURACIÓN</span>
              <span className="well-val">00:32.417</span>
            </div>
          </div>
          <p className="hint">
            Mono alineada a la derecha: los dígitos alinean por columna.
          </p>
        </Section>

        <Section n={5} title="Barra de progreso al 60%">
          <div className="progress cv-in">
            <div className="progress-fill" />
          </div>
          <div className="progress-legend">
            <span>1.42 / 3.80 GB</span>
            <span className="progress-pct">60%</span>
          </div>
        </Section>

        <Section n={6} title="Relación de tamaños: UI 11px vs técnica 10px">
          <p className="prose cv-selectable">
            CyberView importó 342 fotos y 18 videos desde la tarjeta. Este
            párrafo va en Tahoma a 11&nbsp;px, que es el texto de interfaz. Es
            seleccionable porque lleva <code>.cv-selectable</code>; el resto
            del chrome no lo es.
          </p>
          <div className="tech-block">
            <div className="tech-row">
              <span>SCAN COMPLETE</span>
              <span className="tech-val">00:04.218</span>
            </div>
            <div className="tech-row">
              <span>PHOTOS</span>
              <span className="tech-val">342</span>
            </div>
            <div className="tech-row">
              <span>VIDEOS</span>
              <span className="tech-val">18</span>
            </div>
          </div>
        </Section>

        <Section n={7} title="Métricas resueltas (§5.1)">
          <p className="hint">
            Valores calculados ahora mismo. Cambia <code>--cv-scale</code> en{" "}
            <code>:root</code> desde el inspector y todos deben crecer juntos,
            con los bevels todavía a 1&nbsp;px.
          </p>
          <div className="metrics">
            {METRICS.map((m) => (
              <div key={m} className="metric">
                <span className="metric-name cv-selectable">{m}</span>
                <span className="metric-val cv-selectable">
                  {metrics[m] ?? "…"}
                </span>
              </div>
            ))}
          </div>
        </Section>

        <Section n={8} title="Celda de galería (§5.6)">
          <p className="hint">
            La pieza central del producto. Se dibuja sobre escenario negro
            porque es donde vive. Sin miniatura real todavía: el pozo se queda
            en <code>--cv-well</code>, que es justo el estado de carga.
          </p>
          <div className="cells cv-in">
            {GALLERY_DEMO.map((c) => (
              <GalleryCell key={c.key} {...c.props} />
            ))}
          </div>
          <p className="hint">
            El nombre se recorta <strong>por el medio</strong>: con ellipsis de
            cola, <code>DSC01234.JPG</code> y <code>DSC01234.MP4</code> se
            vuelven el mismo texto. Estrecha la ventana para verlo.
          </p>
        </Section>

        <Section n={9} title="Ficha CAMERA INFORMATION (SPEC §14)">
          <div className="meta-row-pair">
            <MetaPanel meta={META_FULL} labels={META_LABELS} />
            <MetaPanel meta={META_PARTIAL} labels={META_LABELS} />
            <MetaPanel meta={{}} labels={META_LABELS} />
          </div>
          <p className="hint">
            Las tres son el mismo componente. SPEC §14 exige que una ficha
            incompleta no falle y que se muestre solo lo que hay:{" "}
            <strong>los bloques sin datos no aparecen</strong>, y no se pinta
            ningún guion de relleno. Una ficha llena de &laquo;—&raquo;
            afirmaría que la cámara no guardó nada, que casi nunca es cierto.
          </p>
        </Section>

        <Section n={10} title="Toolbar y barra de acción">
          <div className="toolbar cv-out">
            <div className="seg">
              {["ALL", "PHOTOS", "VIDEOS"].map((t, i) => (
                <button
                  key={t}
                  type="button"
                  className={i === 0 ? "seg-btn is-on cv-out" : "seg-btn cv-out"}
                >
                  {t}
                </button>
              ))}
            </div>
            <span className="tb-sep" />
            <div className="seg">
              {["128", "192", "256"].map((t, i) => (
                <button
                  key={t}
                  type="button"
                  className={i === 1 ? "seg-btn is-on cv-out" : "seg-btn cv-out"}
                >
                  {t}
                </button>
              ))}
            </div>
            <span className="tb-sep" />
            <input
              className="field cv-in"
              type="search"
              placeholder="Search media…"
              defaultValue=""
            />
          </div>

          <div className="actionbar cv-out">
            <span className="action-count">3 ITEMS SELECTED &middot; 8.4 MB</span>
            <button type="button" className="btn btn-primary cv-out">
              IMPORT
            </button>
          </div>
          <p className="hint">
            Gastan <code>--cv-h-toolbar</code> (28) y{" "}
            <code>--cv-h-actionbar</code> (40), que estaban declarados en §5.1
            sin que los usara nadie.
          </p>
        </Section>

        <Section n={11} title="Campos: texto, lista, casilla y radio">
          <div className="fields">
            <label className="fl">
              <span className="fl-t">DESTINATION</span>
              <input className="field cv-in" defaultValue="D:\Photos\2026" />
            </label>
            <label className="fl">
              <span className="fl-t">SUBFOLDERS</span>
              <select className="field cv-in" defaultValue="date">
                <option value="date">By capture date</option>
                <option value="none">None</option>
              </select>
            </label>
            <label className="fl">
              <span className="fl-t">DESHABILITADO</span>
              <input className="field cv-in" defaultValue="E:\SONY_CARD" disabled />
            </label>
          </div>
          <div className="checks">
            <label className="chk">
              <input type="checkbox" defaultChecked />
              <span className="chk-box cv-in" aria-hidden="true" />
              <span>Skip duplicates</span>
            </label>
            <label className="chk">
              <input type="checkbox" />
              <span className="chk-box cv-in" aria-hidden="true" />
              <span>Eject card when done</span>
            </label>
            <label className="chk is-off">
              <input type="checkbox" disabled />
              <span className="chk-box cv-in" aria-hidden="true" />
              <span className="cv-engraved">Verify checksums</span>
            </label>
            <label className="chk">
              <input type="radio" name="cv-demo" defaultChecked />
              <span className="rad-box cv-in" aria-hidden="true" />
              <span>Copy</span>
            </label>
            <label className="chk">
              <input type="radio" name="cv-demo" />
              <span className="rad-box cv-in" aria-hidden="true" />
              <span>Copy and verify</span>
            </label>
          </div>
          <p className="hint">
            Deshabilitado es texto <strong>grabado</strong>
            (<code>.cv-engraved</code>), no texto gris con opacidad: la
            convención de la época hunde la etiqueta en la chapa.
          </p>
        </Section>

        <Section n={12} title="Menú del orbe (SPEC §21)">
          <div className="orbmenu">
            <span className="orb is-open" />
            <div className="menu">
              <div className="menu-group">CARD</div>
              <div className="menu-item">
                <span>Rescan card</span>
                <span className="menu-key">F5</span>
              </div>
              <div className="menu-item is-hl">Eject card</div>
              <div className="menu-item">
                <span>Card information…</span>
                <span className="menu-key">F4</span>
              </div>
              <div className="menu-item cv-engraved">Format card</div>
              <div className="menu-sep" />
              <div className="menu-group">VIEW</div>
              <div className="menu-item">All media</div>
              <div className="menu-item">Photos</div>
              <div className="menu-item">Videos</div>
              <div className="menu-sep" />
              <div className="menu-item">Settings…</div>
              <div className="menu-item">About CyberView</div>
            </div>
          </div>
          <p className="hint">
            <strong>No hay barra de menú.</strong> La carcasa flota y no tiene
            marco de sistema donde colgarla — el orbe de arriba a la izquierda
            es el único punto de entrada, que es exactamente lo que hace ese
            mismo disco en la referencia de WMP. Lo que era una barra de cinco
            títulos es ahora un solo desplegable con grupos.
          </p>
          <p className="hint">
            Piel <strong>estática</strong>: sin teclado. Radix está aprobado en
            PLAN §4 pero no instalado, y aporta comportamiento, no píxeles —
            entra en la sesión 5, y ya como <code>react-dropdown-menu</code>,
            no <code>react-menubar</code>. Los menús flotan, así que el
            sombreado blando sí está permitido aquí (§5.4).
          </p>
        </Section>

        <Section n={13} title="Diálogo modal: conflicto de duplicados (SPEC §16)">
          <div className="modal-stage">
            <div className="modal-veil" />
            <div className="modal cv-out">
              <div className="modal-bar">FILE ALREADY EXISTS</div>
              <div className="modal-body">
                <p className="prose">
                  <code className="cv-selectable">DSC01234.JPG</code> already
                  exists in the destination folder.
                </p>
                <div className="well cv-in">
                  <div className="well-row">
                    <span className="well-key">ON CARD</span>
                    <span className="well-val">2.41 MB &middot; 12/09/2012</span>
                  </div>
                  <div className="well-row">
                    <span className="well-key">IN DESTINATION</span>
                    <span className="well-val">2.41 MB &middot; 12/09/2012</span>
                  </div>
                </div>
              </div>
              <div className="modal-foot">
                <label className="chk">
                  <input type="checkbox" />
                  <span className="chk-box cv-in" aria-hidden="true" />
                  <span>Apply to all</span>
                </label>
                <span className="modal-gap" />
                <button type="button" className="btn cv-out">SKIP</button>
                <button type="button" className="btn cv-out">RENAME</button>
                <button type="button" className="btn btn-primary cv-out">
                  REPLACE
                </button>
              </div>
            </div>
          </div>
        </Section>

        <Section n={14} title="Chrome menor: scroll, tooltip y estados">
          <div className="minor">
            <div className="scroll-demo cv-in">
              <div className="scroll-demo-inner">
                {Array.from({ length: 14 }, (_, i) => (
                  <div key={i} className="scroll-row">
                    DSC{String(1200 + i).padStart(5, "0")}.JPG
                  </div>
                ))}
              </div>
            </div>
            <div className="minor-col">
              <span className="tooltip">Rescan the card (F5)</span>
              <div className="empty cv-in">
                <span className="empty-t">NO MEDIA ON THIS CARD</span>
                <span className="empty-s">
                  CyberView found no photos or videos in E:\
                </span>
              </div>
              <p className="err">
                CyberView couldn&apos;t access this folder.
              </p>
            </div>
          </div>
          <p className="hint">
            El amarillo del globo es el único de la interfaz. SPEC §3 dice
            &laquo;yellow only when appropriate&raquo; y la ayuda emergente es
            el caso canónico. El error usa <code>--cv-red-ink</code>, que es el
            rojo que sí se lee sobre chasis.
          </p>
        </Section>

        <Section n={15} title="Extras de cámara">
          <div className="extras">
            <div className="extra">
              <h3 className="group-title">Medidor de tarjeta (SPEC §18)</h3>
              <div className="meter cv-in">
                <div className="meter-fill" />
              </div>
              <div className="meter-legend">
                <span>CARD</span>
                <span className="meter-val">1.42 / 3.80 GB</span>
              </div>
            </div>

            <div className="extra">
              <h3 className="group-title">LEDs de fósforo (SPEC §3)</h3>
              <div className="leds cv-in">
                <span className="led">
                  <i className="led-dot is-on" />
                  CARD READY
                </span>
                <span className="led">
                  <i className="led-dot is-busy" />
                  SCANNING
                </span>
                <span className="led">
                  <i className="led-dot" />
                  WRITE PROTECT
                </span>
              </div>
            </div>

            <div className="extra">
              <h3 className="group-title">
                Tarjeta CAMERA STORAGE (SPEC §27)
              </h3>
              <div className="storage-row">
                <div className="storage cv-out">
                  <span className="storage-t">CAMERA STORAGE</span>
                  <span className="meta-plate">SONY DSC-H70</span>
                  <span className="storage-drive">E:</span>
                  <div className="storage-counts">
                    <span>342 PHOTOS</span>
                    <span>18 VIDEOS</span>
                  </div>
                  <button type="button" className="btn cv-out">OPEN</button>
                </div>
                <div className="storage cv-out">
                  <span className="storage-t">CAMERA STORAGE</span>
                  <span className="meta-plate is-unknown">SD CARD</span>
                  <span className="storage-drive">E:</span>
                  <div className="storage-counts">
                    <span>84 PHOTOS</span>
                    <span>0 VIDEOS</span>
                  </div>
                  <button type="button" className="btn cv-out">OPEN</button>
                </div>
              </div>
            </div>
          </div>
          <p className="hint">
            La segunda tarjeta no es un caso de borde: SPEC §27 dice
            &laquo;Do not fake hardware detection&raquo;, así que cuando no se
            sabe el modelo el sistema visual tiene que tener sitio para decirlo
            en vez de inventárselo. Los LEDs van <strong>embutidos en pozo</strong>{" "}
            — es lo que hace un indicador de aparato, y además resuelve que el
            fósforo sobre chasis pálido no contrasta.
          </p>
        </Section>
      </main>
    </div>
  );
}
