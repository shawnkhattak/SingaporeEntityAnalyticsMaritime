import { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AppStateProvider } from "./state/AppState";
import "./styles.css";
import "maplibre-gl/dist/maplibre-gl.css";

import { DEMO_MODE } from "./api";
const Terminal = lazy(() => import("./terminal/Terminal"));
const showDesk = location.protocol==="file:" || /^\/(v|terminal)(\/|$)/.test(location.pathname)
  || (DEMO_MODE && ["/", "/index.html"].includes(location.pathname));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {showDesk ? <Suspense fallback={<p>Loading terminal…</p>}><Terminal /></Suspense> : <AppStateProvider>
      <App />
    </AppStateProvider>}
  </StrictMode>,
);
