import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "/mcp-app/",
  configFile: false,
  plugins: [react()],
  build: {
    outDir: resolve(root, "build/mcp-app"),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(root, "mcp-app.html"),
      output: {
        codeSplitting: false,
        entryFileNames: "mcp-app.js",
        assetFileNames: "mcp-app.[ext]",
      },
    },
  },
});
