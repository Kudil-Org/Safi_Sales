// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./workshop.js";
import "./styles.css";
import "./responsive.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

