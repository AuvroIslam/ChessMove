import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
// core styles first, so page stylesheets (imported by the pages) can build on them
import "./styles/core.css";
import "./styles/fluid.css";
import { AuthProvider } from "./lib/auth";
import { ArenaProvider } from "./lib/arena";
import { App } from "./App";

// Auth first (everyone gets a uid, guests too), then the arena connection, which needs the ID token.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ArenaProvider>
          <App />
        </ArenaProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
