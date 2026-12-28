import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
createRoot(document.getElementById("root")!).render(<App />);
// Offline support and installability. Registration waits for load and quietly does nothing if the browser blocks it.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register(new URL("sw.js", document.baseURI)).catch(() => { /* the app still works online */ }); });
}
