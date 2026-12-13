import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const BSKAP_PREFIX = "/data/bskap-2025/";

function serveBskapDataPlugin(): Plugin {
  const rootDir = __dirname;
  const sourceDataDir = path.resolve(rootDir, "data/bskap-2025");

  const makeMiddleware = () => {
    return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      const urlPath = (req.url || "").split("?")[0];
      if (!urlPath.startsWith(BSKAP_PREFIX)) {
        next();
        return;
      }
      const rel = decodeURIComponent(urlPath.slice(BSKAP_PREFIX.length));
      const target = path.resolve(sourceDataDir, rel);
      // Tolak path traversal keluar dari direktori /data/bskap-2025
      if (!target.startsWith(sourceDataDir + path.sep) && target !== sourceDataDir) {
        res.statusCode = 403;
        res.end("Forbidden");
        return;
      }
      if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        res.statusCode = 404;
        res.end("Not Found");
        return;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      fs.createReadStream(target).pipe(res);
    };
  };

  return {
    name: "serve-bskap-data-lazy",
    configureServer(server) {
      server.middlewares.use(makeMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(makeMiddleware());
    },
    closeBundle() {
      const distDataDir = path.resolve(rootDir, "dist/data/bskap-2025");
      if (fs.existsSync(sourceDataDir)) {
        fs.mkdirSync(path.dirname(distDataDir), { recursive: true });
        fs.cpSync(sourceDataDir, distDataDir, { recursive: true });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), serveBskapDataPlugin()],
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
});
