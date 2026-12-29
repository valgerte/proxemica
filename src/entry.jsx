import "@fontsource/golos-text/cyrillic-900.css";
import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "@fontsource/golos-text/cyrillic-400.css";
import "@fontsource/golos-text/latin-400.css";
import "@fontsource/golos-text/cyrillic-500.css";
import "@fontsource/golos-text/cyrillic-600.css";
import "@fontsource/golos-text/latin-600.css";
import "@fontsource/golos-text/latin-500.css";
import "@fontsource/golos-text/cyrillic-700.css";
import "@fontsource/golos-text/latin-700.css";
import "./style.css";

const root = createRoot(document.getElementById("root"));
flushSync(() => root.render(<App />));

// The scene and audio controller bind to the interface after React mounts it.
await import("./main.js");
