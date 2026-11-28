import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8787",
      // Arena matches (WebSocket, see docs/ARENA.md section 6)
      "/ws": { target: "ws://localhost:8787", ws: true },
    },
    fs: {
      // The dev server serves any file under the project root by path. Keep the ranked banks
      // (server/data), the server code, build scripts and caches, the emulator data (accounts)
      // and logs out of reach (docs/ARENA.md section 10). The first four are Vite's defaults.
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/server/**",
        "**/scripts/**",
        "**/.firebase-data/**",
        "**/.claude/**",
        "*.log",
      ],
    },
  },
});
