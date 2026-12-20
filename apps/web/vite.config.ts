import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Dev only: same-origin /api → API :3002 (mirrors the nginx proxy in Docker prod).
    proxy: {
      "/api": "http://localhost:3002",
      "/health": "http://localhost:3002",
    },
  },
});
