import { resolve } from "path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
// @ts-expect-error plain JS module shared with the production server
import { createApi } from "./server/api.mjs";

/** Serves the same API as production from the Vite dev server, so `pnpm web` is one process. */
function devApi(env: Record<string, string>): Plugin {
  return {
    name: "notetaker-dev-api",
    async configureServer(server) {
      const api = await createApi({
        ...env,
        DATA_DIR: env.DATA_DIR || resolve(__dirname, ".data"),
        ALLOW_NO_PASSWORD: env.APP_PASSWORD ? "" : "true",
      });
      server.middlewares.use((req, res, next) => {
        void api.handle(req, res).then((handled: boolean) => {
          if (!handled) next();
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), devApi(loadEnv(mode, __dirname, ""))],
  resolve: { alias: { "@": resolve(__dirname, "src") } },
  // The editor alone is ~1 MB minified; it is split out and loaded with the first note.
  build: { chunkSizeWarningLimit: 1500 },
}));
