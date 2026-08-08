import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `npm run dev` (repo root) runs `netlify dev`, which serves this app AND
// proxies /api/* to the local Netlify Functions per netlify.toml's redirects
// — that's the way to test the full stack locally. Running `vite` directly
// (via `npm run dev:web`) is UI-only: there's no API to proxy to without a
// running function emulator, so /api calls will just fail.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
});
