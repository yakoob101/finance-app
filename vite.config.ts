import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// strictPort: if the old copy is still running, stop with a message instead of quietly opening on another address.
// Each address has its own saved data, so a different port would look like an empty app.
export default defineConfig({ base: "./", plugins: [react()], server: { port: 5173, strictPort: true } });
