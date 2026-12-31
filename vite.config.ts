import { defineConfig } from "vite";
import { fileURLToPath, URL } from "node:url";
export default defineConfig(({ mode }) => ({
  base: "./",
  server: { host: "0.0.0.0" },
  resolve: (mode === "simulation" || mode === "hybrid-simulation") ? {
    alias: { peerjs: fileURLToPath(new URL("./tests/peer-simulation.js", import.meta.url)) },
  } : undefined,
}));
