import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Byggs rakt in i Python-paketet, så att servern kan leverera appen.
// Under utveckling (npm run dev) skickas /api vidare till  fotoar --demo --no-open
export default defineConfig({
  plugins: [react()],
  build: { outDir: "../src/fotoar/web", emptyOutDir: true },
  server: { proxy: { "/api": "http://localhost:8765" } },
});
