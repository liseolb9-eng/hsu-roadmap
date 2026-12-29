import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { ocrFiles } from "./tools/ocr_files.ts";

export default defineConfig({
  plugins: [react(), ocrFiles()],
  server: { proxy: { "/api": "http://localhost:8787" } },
  build: { chunkSizeWarningLimit: 1200 },
});
