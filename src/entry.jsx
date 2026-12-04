import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./style.css";

const root = createRoot(document.getElementById("root"));
flushSync(() => root.render(<App />));

// The scene and audio controller bind to the interface after React mounts it.
await import("./main.js");
