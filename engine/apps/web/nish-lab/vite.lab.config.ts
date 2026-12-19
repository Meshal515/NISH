// Builds the design lab alone (no router, server or translations): small enough to run beside a live engine.
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

import { tailwindPlugins } from "../vite/tailwind";

export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [react(), tailwindPlugins(false)],
  resolve: { tsconfigPaths: true, dedupe: ["react", "react-dom"] },
  build: {
    outDir: process.env.NISH_LAB_OUT ?? "dist",
    emptyOutDir: true,
    rollupOptions: { input: { lab: "index.html", phone: "phone.html", mic: "mic.html", call: "call.html" } },
  },
});
