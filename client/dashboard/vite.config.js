
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync
} from "node:fs";

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const dashboardRoot = fileURLToPath(new URL(".", import.meta.url));
const clientRoot = resolve(dashboardRoot, "..");

const legacyFiles = {
  "/legacy-login": {
    file: "index.html",
    type: "text/html; charset=utf-8"
  },
  "/legacy-login/": {
    file: "index.html",
    type: "text/html; charset=utf-8"
  },
  "/legacy-login/index.html": {
    file: "index.html",
    type: "text/html; charset=utf-8"
  },
  "/legacy-login/styles.css": {
    file: "styles.css",
    type: "text/css; charset=utf-8"
  },
  "/legacy-login/app.js": {
    file: "app.js",
    type: "text/javascript; charset=utf-8"
  },
  "/legacy-login/auth-api.js": {
    file: "auth-api.js",
    type: "text/javascript; charset=utf-8"
  }
};

function legacyLoginAssets(apiBaseUrl) {
  return {
    name: "edumitra-legacy-login-assets",

    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(
          request.url ?? "/",
          "http://localhost"
        ).pathname;

        if (pathname === "/legacy-login/api-config.js") {
          response.statusCode = 200;
          response.setHeader(
            "Content-Type",
            "text/javascript; charset=utf-8"
          );

          response.end(
            `window.EDUMITRA_API_BASE_URL = ${JSON.stringify(apiBaseUrl)};`
          );

          return;
        }

        const asset = legacyFiles[pathname];

        if (!asset) {
          next();
          return;
        }

        response.statusCode = 200;
        response.setHeader("Content-Type", asset.type);

        response.end(
          readFileSync(resolve(clientRoot, asset.file))
        );
      });
    },

    writeBundle(outputOptions) {
      const outputDirectory =
        outputOptions.dir ?? resolve(dashboardRoot, "dist");

      const destination = resolve(
        outputDirectory,
        "legacy-login"
      );

      mkdirSync(destination, { recursive: true });

      for (const filename of [
        "index.html",
        "styles.css",
        "app.js",
        "auth-api.js"
      ]) {
        copyFileSync(
          resolve(clientRoot, filename),
          resolve(destination, filename)
        );
      }

      writeFileSync(
        resolve(destination, "api-config.js"),
        `window.EDUMITRA_API_BASE_URL = ${JSON.stringify(apiBaseUrl)};\n`
      );
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, dashboardRoot, "");

  const apiBaseUrl = env.VITE_API_BASE_URL || "/api";

  const apiProxyTarget =
    env.VITE_API_PROXY_TARGET || "http://localhost:5000";

  return {
    plugins: [
      react(),
      tailwindcss(),
      legacyLoginAssets(apiBaseUrl)
    ],

    server: {
      proxy: {
        "/api": {
          target: apiProxyTarget,
          changeOrigin: true
        }
      }
    },

    build: {
      outDir: resolve(dashboardRoot, "dist"),
      emptyOutDir: true
    }
  };
});
