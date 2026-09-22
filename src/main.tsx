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
import { CrashBoundary, installCrashReport, reportCrash } from "./dev/crash";
import { installEdgeDebug, seedDemo } from "./dev/fixture";
import { installMediaProbe } from "./dev/media";
import { applyChassisScale, applyStoredTheme } from "./startup";

/* Lo PRIMERO de todo, antes incluso de la escala.
 *
 * Una ventana sin marco de sistema no sabe decir que se ha roto: si algo
 * lanza aquí, React no monta, y lo que queda es el fondo del `body`
 * recortado por la silueta — una mancha del color del chasis que no dice
 * nada. Instalado el primero, cualquier fallo posterior se pinta encima. */
installCrashReport();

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

/* Y la sonda de vídeo: Ctrl+Shift+M dice qué le pasa a cada `<video>` de
 * la pantalla. Sin pulsarlo no hace nada. */
installMediaProbe();

/* Y el arranque, envuelto por los dos lados: el `try` coge lo que falle
 * al montar y el boundary lo que falle en cualquier render posterior. */
try {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <CrashBoundary>
        <App />
      </CrashBoundary>
    </React.StrictMode>,
  );
} catch (error) {
  reportCrash(error, "mount");
}
