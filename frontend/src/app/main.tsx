import React from "react";
import ReactDOM from "react-dom/client";

/* El orden importa: los tokens oscuros sobrescriben a los claros. */
import "../styles/reset.css";
import "../styles/fonts.css";
import "../styles/tokens.light.css";
import "../styles/tokens.dark.css";
import "../styles/chrome.css";
import "../styles/motion.css";

import App from "./App";
import { CrashBoundary, installCrashReport, reportCrash } from "./crash";
import { prepare } from "./startup";
import { isFirstRun } from "../services/firstRun";
import { useUi } from "../store/ui";

/* Lo primero de todo: una ventana sin marco no sabe decir que se ha roto.
 * Sin esto, un fallo al arrancar es una mancha del color del chasis. */
installCrashReport();

async function start(): Promise<void> {
  if (import.meta.env.DEV) {
    const { forcedWindow, installDev } = await import("../dev");
    prepare(forcedWindow());
    installDev();
  } else {
    prepare({});
    if (isFirstRun()) useUi.getState().setView("welcome");
  }

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <CrashBoundary>
        <App />
      </CrashBoundary>
    </React.StrictMode>,
  );
}

start().catch((error: unknown) => reportCrash(error, "mount"));
