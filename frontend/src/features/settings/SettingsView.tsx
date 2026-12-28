import { useEffect, useState } from "react";

import "./SettingsView.css";

import { chooseFolder } from "../../services/dialog";
import { defaultDestination } from "../../services/import";
import { chime } from "../../services/sound";
import { THUMB_STEPS, type ThumbStep } from "../../services/thumbs";
import type { Theme } from "../../services/settings";
import { useNotice } from "../../store/notice";
import { useSettings } from "../../store/settings";
import { STRINGS } from "../../strings";
import { fadeEdges } from "../../ui/fadeEdges";

/* ═══════════════════════════════════════════════════════════════════════
 * SettingsView — los tres ajustes que el programa sabe usar.
 *
 * `SPEC.md` §29 pide cinco. Aquí van tres, y los otros dos faltan a
 * propósito: el idioma no existe hasta que exista la traducción, y la
 * organización de carpetas no hasta que `plan_import` acepte la plantilla
 * desde aquí. Un ajuste que no ajusta nada es la misma mentira que un
 * botón inerte.
 *
 * Los tres se guardan al tocarlos, sin botón de guardar: son
 * preferencias, no un formulario, y "aplicar" convertiría cambiar el tema
 * en un trámite de dos pasos.
 *
 * Es INTERIOR entero —vive dentro del escenario— así que todo sale del
 * kit de `chrome.css`: `.cv-well`, `.cv-chk`, `.cv-btn`. Aquí no se
 * inventa ningún relieve.
 * ═══════════════════════════════════════════════════════════════════════ */

const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: STRINGS.settings.themeSystem },
  { value: "light", label: STRINGS.settings.themeLight },
  { value: "dark", label: STRINGS.settings.themeDark },
];

const STEP_LABELS: Record<ThumbStep, string> = {
  128: STRINGS.toolbar.small,
  192: STRINGS.toolbar.medium,
  256: STRINGS.toolbar.large,
};

export default function SettingsView() {
  const theme = useSettings((s) => s.theme);
  const setTheme = useSettings((s) => s.setTheme);
  const step = useSettings((s) => s.thumbStep);
  const setStep = useSettings((s) => s.setThumbStep);
  const destination = useSettings((s) => s.destination);
  const largeText = useSettings((s) => s.largeText);
  const setLargeText = useSettings((s) => s.setLargeText);
  const sounds = useSettings((s) => s.sounds);
  const setSounds = useSettings((s) => s.setSounds);
  const setDestination = useSettings((s) => s.setDestination);
  const openCards = useSettings((s) => s.openCards);
  const change = useSettings((s) => s.change);

  /* La sugerencia de Rust, solo para enseñarla mientras no haya elección.
   * No se guarda: guardarla convertiría una sugerencia en una decisión
   * que el usuario no ha tomado, y dejaría de seguir a `Pictures` si esa
   * carpeta se mueve. */
  const [suggested, setSuggested] = useState<string | null>(null);

  useEffect(() => {
    if (destination !== null) return;

    let alive = true;
    defaultDestination()
      .then((path) => {
        if (alive) setSuggested(path);
      })
      /* Fuera de Tauri el comando no existe, y quedarse sin sugerencia no
       * rompe nada: se enseña que no hay ninguna. */
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, [destination]);

  const pick = () => {
    void chooseFolder()
      .then((folder) => {
        if (folder !== null) setDestination(folder);
      })
      .catch(useNotice.getState().report);
  };

  return (
    <div className="settings" ref={fadeEdges}>
      <h1 className="settings-title">{STRINGS.settings.title}</h1>

      <section className="settings-group">
        <h2 className="settings-key">{STRINGS.settings.theme}</h2>
        <div className="settings-row cv-well" role="radiogroup" aria-label={STRINGS.settings.theme}>
          {THEMES.map((option) => (
            <label key={option.value} className="cv-chk">
              <input
                type="radio"
                name="cv-theme"
                value={option.value}
                checked={option.value === theme}
                onChange={() => setTheme(option.value)}
              />
              <span className="cv-rad-box" aria-hidden="true" />
              {option.label}
            </label>
          ))}
        </div>
      </section>

      <section className="settings-group">
        <h2 className="settings-key">{STRINGS.settings.thumbs}</h2>
        <div className="settings-row cv-well" role="radiogroup" aria-label={STRINGS.settings.thumbs}>
          {THUMB_STEPS.map((value) => (
            <label key={value} className="cv-chk">
              <input
                type="radio"
                name="cv-thumb"
                value={value}
                checked={value === step}
                onChange={() => setStep(value)}
              />
              <span className="cv-rad-box" aria-hidden="true" />
              {STEP_LABELS[value]}
            </label>
          ))}
        </div>
      </section>

      {/* Accesibilidad. `SPEC.md` §31 pide no sacrificarla por nostalgia,
          y este es el ajuste que `PLAN.md` §5.2 nombraba y no existía.

          Dos opciones en un radiogroup y no una casilla: "ON/OFF" dice
          qué está puesto ahora sin tener que interpretar una marca, y
          deja sitio a un tercer paso el día que haga falta. */}
      <div className="settings-pair">
      <section className="settings-group">
        <h2 className="settings-key">{STRINGS.settings.largeText}</h2>
        <div
          className="settings-row cv-well"
          role="radiogroup"
          aria-label={STRINGS.settings.largeText}
        >
          {[false, true].map((value) => (
            <label key={String(value)} className="cv-chk">
              <input
                type="radio"
                name="cv-large-text"
                checked={value === largeText}
                onChange={() => setLargeText(value)}
              />
              <span className="cv-rad-box" aria-hidden="true" />
              {value ? STRINGS.settings.largeTextOn : STRINGS.settings.largeTextOff}
            </label>
          ))}
        </div>
        <p className="settings-hint">{STRINGS.settings.largeTextHint}</p>
      </section>

      <section className="settings-group">
        <h2 className="settings-key">{STRINGS.settings.sounds}</h2>
        <div className="settings-row cv-well" role="radiogroup" aria-label={STRINGS.settings.sounds}>
          {[false, true].map((value) => (
            <label key={String(value)} className="cv-chk">
              <input
                type="radio"
                name="cv-sounds"
                checked={value === sounds}
                onChange={() => {
                  setSounds(value);
                  /* Al encenderlos se oye cómo suenan. */
                  if (value) void chime("card").catch(() => {});
                }}
              />
              <span className="cv-rad-box" aria-hidden="true" />
              {value ? STRINGS.settings.largeTextOn : STRINGS.settings.largeTextOff}
            </label>
          ))}
        </div>
        <p className="settings-hint">{STRINGS.settings.soundsHint}</p>
      </section>
      </div>

      <section className="settings-group">
        <h2 className="settings-key">{STRINGS.settings.destination}</h2>
        <div className="settings-dest cv-well">
          {/* La ruta en mono y a la izquierda: es un dato técnico, y leerla
              es la única forma de saber si es la correcta. */}
          <span className={destination === null ? "settings-path is-unset" : "settings-path"}>
            {destination ?? suggested ?? STRINGS.settings.unset}
          </span>
          <button type="button" className="cv-btn" onClick={pick}>
            {STRINGS.settings.choose}
          </button>
        </div>
        {/* La invariante, dicha donde importa. */}
        <p className="settings-hint">{STRINGS.settings.destinationHint}</p>
      </section>

      <section className="settings-group">
        <h2 className="settings-key">{STRINGS.settings.cards}</h2>
        <div className="settings-row cv-well" role="radiogroup" aria-label={STRINGS.settings.cards}>
          {[false, true].map((value) => (
            <label key={String(value)} className="cv-chk">
              <input type="radio" name="cv-cards" checked={value === openCards} onChange={() => change({ openCards: value })} />
              <span className="cv-rad-box" aria-hidden="true" />
              {value ? STRINGS.settings.cardsOpen : STRINGS.settings.cardsAsk}
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
