import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
// Adds the PWA tags to the built page, without touching the source index.html.
const pwaTags = (): Plugin => ({
  name: "pwa-tags",
  transformIndexHtml: () => [
    { tag: "link", attrs: { rel: "manifest", href: "./manifest.webmanifest" }, injectTo: "head" },
    { tag: "meta", attrs: { name: "theme-color", content: "#0b6b86" }, injectTo: "head" },
    { tag: "link", attrs: { rel: "apple-touch-icon", href: "./icon-192.png" }, injectTo: "head" },
  ],
});
// strictPort: if the old copy is still running, stop with a message instead of quietly opening on another address.
// Each address has its own saved data, so a different port would look like an empty app.
export default defineConfig({ base: "./", plugins: [react(), pwaTags()], server: { port: 5173, strictPort: true } });
