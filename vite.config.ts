import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createReadStream, existsSync, statSync } from "node:fs";

// Solo in sviluppo: serve in sola lettura i pacchetti di prova (/__pack/dl0, /__pack/dl1)
// e una copia del vecchio Tavolo VTT (/__old/) per le prove di compatibilità.
// Percorsi sovrascrivibili con TAVOLO_DL0, TAVOLO_DL1, TAVOLO_OLD_VTT.
const GD = "D:/GDRIVE/H/DND -Campagna Dragonlance/4_CAMPAGNA";
const PACKS: Record<string, string> = {
  dl0: process.env.TAVOLO_DL0 || `${GD}/DL0_Saltmarsh/TAVOLO_VTT/DL0_Saltmarsh.tavolo.zip`,
  dl1: process.env.TAVOLO_DL1 || `${GD}/DL1/TAVOLO_VTT/DL1_Sessione_01_v3.tavolo.zip`,
};
const OLD = process.env.TAVOLO_OLD_VTT || "";

function devFiles(): Plugin {
  return {
    name: "tavolo-dev-files",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || "").split("?")[0];
        let file = "", type = "application/zip";
        const m = url.match(/^\/__pack\/(\w+)$/);
        if (m && PACKS[m[1]]) file = PACKS[m[1]];
        else if (OLD && (url === "/__old/" || url === "/__old/index.html")) { file = OLD; type = "text/html; charset=utf-8"; }
        if (!file) return next();
        if (!existsSync(file)) { res.statusCode = 404; res.end("non trovato"); return; }
        res.setHeader("Content-Type", type);
        res.setHeader("Content-Length", String(statSync(file).size));
        createReadStream(file).pipe(res);
      });
    },
  };
}

// base relativa: funziona su GitHub Pages (/tavolo/) e servita da un server locale in LAN
export default defineConfig({
  base: "./",
  plugins: [react(), devFiles()],
  build: { target: "es2020", outDir: "dist" },
  server: { port: 5180, host: "127.0.0.1" },
});
