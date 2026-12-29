import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
createRoot(document.getElementById("root")!).render(<App />);
// Offline support and installability. Registration waits for load and quietly does nothing if the browser blocks it.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const sw = navigator.serviceWorker;
    let reloading = false;
    const showUpdate = (waiting: ServiceWorker) => {
      if (document.querySelector(".update-banner")) return;
      const bar = document.createElement("div");
      bar.className = "update-banner"; bar.setAttribute("role", "status");
      const text = document.createElement("span"); text.textContent = "A new version of My Money is ready.";
      const btn = document.createElement("button"); btn.type = "button"; btn.textContent = "Reload to update";
      btn.addEventListener("click", () => { reloading = true; btn.disabled = true; waiting.postMessage({ type: "SKIP_WAITING" }); });
      bar.append(text, btn); document.body.append(bar);
    };
    sw.addEventListener("controllerchange", () => { if (reloading) window.location.reload(); });
    const watch = (worker: ServiceWorker | null) => {
      if (!worker) return;
      worker.addEventListener("statechange", () => { if (worker.state === "installed" && sw.controller) showUpdate(worker); });
    };
    sw.register(new URL("sw.js", document.baseURI)).then(reg => {
      if (reg.waiting && sw.controller) showUpdate(reg.waiting);
      if (reg.installing) watch(reg.installing);
      reg.addEventListener("updatefound", () => watch(reg.installing));
    }).catch(() => { /* the app still works online */ });
  });
}
