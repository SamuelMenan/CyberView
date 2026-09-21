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
import { installEdgeDebug, seedDemo } from "./dev/fixture";
import { applyChassisScale, applyStoredTheme } from "./startup";

/* La escala ANTES de montar: cambia `--cv-u`, o sea todas las medidas
 * del programa. Aplicarla después repintaría el aparato entero a otro
 * tamaño delante del usuario. */
applyChassisScale();

/* Y el tema por el mismo motivo, en la otra dimensión: aplicarlo después
 * de montar da el parpadeo de claro-a-oscuro, que aquí no es un fondo
 * sino el aparato entero. */
applyStoredTheme();

/* Y sembrar también antes: hacerlo después haría parpadear la pantalla
 * vacía y ensuciaría cualquier captura. Sin `?demo=1` no hace nada. */
seedDemo();

/* Diagnóstico visual del canto: pinta body de magenta y mide el trazado.
 * Sin `?edge=1` no hace nada. */
installEdgeDebug();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
