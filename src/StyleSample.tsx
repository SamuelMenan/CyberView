import { useEffect, useState } from "react";
import type { ReactNode } from "react";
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
    ],
  },
  {
    title: "Escenario",
    note: "no cambia en oscuro",
    tokens: ["--cv-stage", "--cv-well", "--cv-well-line"],
  },
  {
    title: "Acento",
    note: "no cambia en oscuro",
    tokens: ["--cv-blue-deep", "--cv-blue", "--cv-blue-lit", "--cv-select"],
  },
  {
    title: "Lecturas",
    note: "no cambia en oscuro",
    tokens: ["--cv-phosphor", "--cv-amber", "--cv-red"],
  },
  {
    title: "Tinta",
    note: "derivado — no está en PLAN §5.3",
    tokens: [
      "--cv-ink",
      "--cv-ink-dim",
      "--cv-ink-stage",
      "--cv-phosphor-dim",
      "--cv-focus",
    ],
  },
];

const METRICS = [
  "--cv-h-titlebar",
  "--cv-h-menubar",
  "--cv-h-toolbar",
  "--cv-h-actionbar",
  "--cv-h-statusbar",
  "--cv-w-panel-left",
  "--cv-w-panel-right",
  "--cv-gutter",
  "--cv-grid",
  "--cv-fs-ui",
  "--cv-fs-tech",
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

export default function StyleSample() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const allTokens = TOKEN_GROUPS.flatMap((g) => g.tokens);
  const colors = useResolvedColors(allTokens, theme);
  const metrics = useMeasuredMetrics(METRICS, theme);

  return (
    <div className="sample">
      {/* Barra de título de 22px. Es obligatoria: la ventana está en
          decorations:false y sin un data-tauri-drag-region no se puede
          mover. De paso, primer vistazo a la titlebar real. */}
      <header className="titlebar cv-out" data-tauri-drag-region>
        <span className="titlebar-text" data-tauri-drag-region>
          CYBERVIEW — SISTEMA VISUAL
        </span>
        <button
          className="theme-toggle cv-out"
          onClick={() => setTheme(theme === "light" ? "dark" : "light")}
          title="Alternar claro / oscuro"
        >
          {theme === "light" ? "CLARO" : "OSCURO"}
        </button>
      </header>

      <main className="scroll">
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
      </main>
    </div>
  );
}
