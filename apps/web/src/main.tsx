import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { startOfflineRuntime } from "./offline/registerOffline.ts";
import { startStorageCapabilityProbe } from "./storage/storageCapabilityStore.ts";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

declare global {
  interface Window {
    __lhBooted?: boolean;
    __lhBootTimer?: number;
  }
}
window.__lhBooted = true;
if (typeof window.__lhBootTimer === "number") {
  window.clearTimeout(window.__lhBootTimer);
}

void startOfflineRuntime();
void startStorageCapabilityProbe();
