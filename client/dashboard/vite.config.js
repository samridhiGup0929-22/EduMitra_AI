import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const dashboardRoot = fileURLToPath(new URL(".", import.meta.url));
const clientRoot = resolve(dashboardRoot, "..");
const legacyFiles = {
  "/legacy-login": { file: "index.html", type: "text/html; charset=utf-8" },
  "/legacy-login/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/legacy-login/index.html": { file: "index.html", type: "text/html; charset=utf-8" },
  "/legacy-login/styles.css": { file: "styles.css", type: "text/css; charset=utf-8" },
  "/legacy-login/app.js": { file: "app.js", type: "text/javascript; charset=utf-8" }
};

function legacyLoginAssets() {
  return {
    name: "edumitra-legacy-login-assets",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
        const asset = legacyFiles[pathname];

        if (!asset) {
          next();
          return;
        }

        response.statusCode = 200;
        response.setHeader("Content-Type", asset.type);
        response.end(readFileSync(resolve(clientRoot, asset.file)));
      });
    },
    writeBundle(outputOptions) {
      const outputDirectory = outputOptions.dir ?? resolve(clientRoot, "dist");
      const destination = resolve(outputDirectory, "legacy-login");
      mkdirSync(destination, { recursive: true });

      for (const filename of ["index.html", "styles.css", "app.js"]) {
        copyFileSync(resolve(clientRoot, filename), resolve(destination, filename));
      }
    }
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), legacyLoginAssets()],
  build: {
    outDir: resolve(clientRoot, "dist"),
    emptyOutDir: true
  }
});
