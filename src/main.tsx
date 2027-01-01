import { createRoot } from "react-dom/client";
import { App } from "./App";
import { engine } from "./store";
import { registerAppWorker } from "./notifications";
import "./styles.css";
createRoot(document.getElementById("root")!).render(<App />);
void engine.start();
window.addEventListener("pagehide", () => engine.dispose());
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
if (import.meta.env.PROD) void registerAppWorker();
