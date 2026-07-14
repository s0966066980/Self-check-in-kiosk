import cors from "cors";
import express from "express";
import { createRouter } from "./routes.js";
import { loadSettings } from "./settingsStore.js";

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? "0.0.0.0";

async function main() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "256kb" }));
  app.use(createRouter());

  // Ensure settings file exists on boot.
  const settings = await loadSettings();

  app.listen(PORT, HOST, () => {
    console.log(`[kiosk-server] listening on http://${HOST}:${PORT}`);
    console.log(
      `[kiosk-server] Ollama ${settings.ollamaBaseUrl} model=${settings.model} enabled=${settings.enabled}`,
    );
  });
}

main().catch((error) => {
  console.error("[kiosk-server] failed to start", error);
  process.exit(1);
});
