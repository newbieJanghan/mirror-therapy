import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { MirrorView, SettingsView } from "./App";

// Both windows load the same page; the window label decides which view to render.
const isSettings = getCurrentWindow().label === "settings";
document.body.classList.add(isSettings ? "is-settings" : "is-mirror");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>{isSettings ? <SettingsView /> : <MirrorView />}</React.StrictMode>,
);
