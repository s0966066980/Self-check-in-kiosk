import { timingSafeEqual } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { interpretWithOllama } from "./interpret.js";
import { checkOllamaHealth, listOllamaModels } from "./ollamaClient.js";
import { loadSettings, updateSettings } from "./settingsStore.js";
import type { DocumentScanGateway } from "./documentScan.js";
import { createDocumentScanRouter } from "./documentScanRoutes.js";
import type { ScanRateLimit } from "./documentScanRoutes.js";

const settingsPatchSchema = z.object({
  enabled: z.boolean().optional(),
  ollamaBaseUrl: z.string().url().optional(),
  model: z.string().min(1).optional(),
  temperature: z.number().min(0).max(1.5).optional(),
  numPredict: z.number().int().min(32).max(2048).optional(),
  systemPrompt: z.string().min(20).max(8000).optional(),
});

const interpretSchema = z.object({
  transcript: z.string().min(1).max(2000),
  locale: z.string().min(2).max(16).default("zh-Hant"),
  page: z.string().min(1).max(32).default("welcome"),
});

/** Admin dry-run: optional draft settings override (not persisted). */
const adminTestSchema = interpretSchema.extend({
  settings: settingsPatchSchema.optional(),
});

export function createRouter(options: {
  ocrGateway: DocumentScanGateway;
  scanRateLimit?: ScanRateLimit;
  kioskApiToken?: string;
  adminApiToken?: string;
}): Router {
  const router = Router();

  const requireToken = (token: string | undefined, header: string): RequestHandler =>
    (req, res, next) => {
      if (!token) {
        next();
        return;
      }
      const supplied = req.get(header) ?? "";
      const expectedBytes = Buffer.from(token);
      const suppliedBytes = Buffer.from(supplied);
      if (
        expectedBytes.length !== suppliedBytes.length ||
        !timingSafeEqual(expectedBytes, suppliedBytes)
      ) {
        res.status(401).json({ error: { code: "UNAUTHORIZED" } });
        return;
      }
      next();
    };

  router.use(
    "/api/document-scans",
    requireToken(
      options.kioskApiToken ?? process.env.KIOSK_API_TOKEN,
      "x-kiosk-token",
    ),
    createDocumentScanRouter(options.ocrGateway, options.scanRateLimit),
  );

  router.get("/health", async (_req, res) => {
    const settings = await loadSettings();
    const [ollamaReachable, ocrStatus] = await Promise.all([
      checkOllamaHealth(settings.ollamaBaseUrl),
      options.ocrGateway.status(),
    ]);
    res.json({
      ok: true,
      service: "kiosk-server",
      ollamaReachable,
      model: settings.model,
      assistantEnabled: settings.enabled,
      ocrReady: ocrStatus.ready,
      ocrVersion: ocrStatus.pipelineVersion ?? null,
      ocrModel: ocrStatus.modelProfile ?? null,
    });
  });

  router.use(
    "/api/admin",
    requireToken(
      options.adminApiToken ?? process.env.ADMIN_API_TOKEN,
      "x-admin-token",
    ),
  );

  router.get("/api/admin/ocr/status", async (_req, res) => {
    res.json(await options.ocrGateway.status());
  });

  /** Public runtime config for kiosk clients (no secrets). */
  router.get("/api/runtime-config", async (_req, res) => {
    const settings = await loadSettings();
    const ollamaReachable = await checkOllamaHealth(settings.ollamaBaseUrl);
    res.json({
      enabled: settings.enabled,
      model: settings.model,
      ollamaReachable,
    });
  });

  /** Kiosk: interpret speech / free text via Ollama (with fallback). */
  router.post("/api/assistant/interpret", async (req, res) => {
    const parsed = interpretSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid request", details: parsed.error.flatten() });
      return;
    }

    const settings = await loadSettings();
    const result = await interpretWithOllama(settings, parsed.data);
    res.json(result);
  });

  /** Admin: full settings. */
  router.get("/api/admin/settings", async (_req, res) => {
    const settings = await loadSettings();
    res.json(settings);
  });

  router.put("/api/admin/settings", async (req, res) => {
    const parsed = settingsPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid settings", details: parsed.error.flatten() });
      return;
    }

    const saved = await updateSettings(parsed.data);
    res.json(saved);
  });

  /** Admin: list models from configured Ollama host. */
  router.get("/api/admin/ollama/models", async (req, res) => {
    const settings = await loadSettings();
    const baseUrl =
      typeof req.query.baseUrl === "string" && req.query.baseUrl.trim()
        ? req.query.baseUrl.trim().replace(/\/$/, "")
        : settings.ollamaBaseUrl;

    try {
      const models = await listOllamaModels(baseUrl);
      res.json({ baseUrl, models });
    } catch (error) {
      res.status(502).json({
        error: "Failed to list Ollama models",
        message: error instanceof Error ? error.message : String(error),
        baseUrl,
      });
    }
  });

  /** Admin: connectivity probe. */
  router.get("/api/admin/ollama/status", async (req, res) => {
    const settings = await loadSettings();
    const baseUrl =
      typeof req.query.baseUrl === "string" && req.query.baseUrl.trim()
        ? req.query.baseUrl.trim().replace(/\/$/, "")
        : settings.ollamaBaseUrl;
    const reachable = await checkOllamaHealth(baseUrl);
    res.json({ baseUrl, reachable, configuredModel: settings.model });
  });

  /** Admin: quick test interpret without going through kiosk. */
  router.post("/api/admin/assistant/test", async (req, res) => {
    const parsed = adminTestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid request", details: parsed.error.flatten() });
      return;
    }
    const saved = await loadSettings();
    // Prefer form draft from Admin so users can try a model before saving.
    const settings = parsed.data.settings
      ? { ...saved, ...parsed.data.settings }
      : saved;
    const { transcript, locale, page } = parsed.data;
    const result = await interpretWithOllama(settings, {
      transcript,
      locale,
      page,
    });
    res.json(result);
  });

  return router;
}
