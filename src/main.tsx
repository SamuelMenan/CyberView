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

import App from "./App";
import { seedDemo } from "./dev/fixture";

/* Antes de montar: sembrar después haría parpadear la pantalla vacía y
 * ensuciaría cualquier captura. Sin `?demo=1` no hace nada. */
seedDemo();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
