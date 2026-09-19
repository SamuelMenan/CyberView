import React from "react";
import ReactDOM from "react-dom/client";

/* Orden importante: reset → fuentes → tokens claro → tokens oscuro →
 * relieve. Los tokens oscuros van después de los claros porque los
 * sobrescriben bajo [data-theme="dark"]. */
import "./styles/reset.css";
import "./styles/fonts.css";
import "./styles/tokens.light.css";
import "./styles/tokens.dark.css";
import "./styles/chrome.css";

/* TEMPORAL (sesión 4): se monta la página de muestra en lugar de App para
 * revisar el sistema visual. Se revierte en la sesión 5. */
import StyleSample from "./StyleSample";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <StyleSample />
  </React.StrictMode>,
);
