import { createRoot } from "react-dom/client";
import { App } from "./App";
import { engine } from "./store";
import "./styles.css";
createRoot(document.getElementById("root")!).render(<App />);
void engine.start();
window.addEventListener("pagehide", () => engine.dispose());
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("./sw.js").catch(() => {
      /* online app remains usable */
    });
  });
}
